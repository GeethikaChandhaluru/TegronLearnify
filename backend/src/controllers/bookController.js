const asyncHandler = require('express-async-handler');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const streamifier = require('streamifier');
const jwt = require('jsonwebtoken');
const Book = require('../models/Book');

// ── Cloudinary config (reads from .env) ──────────────────
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// ── Multer: keep files in memory (no disk write) ─────────
const upload = multer({ storage: multer.memoryStorage() });
const uploadFields = upload.fields([
  { name: 'thumbnail', maxCount: 1 },
  { name: 'pdfFile', maxCount: 1 },
]);

// Helper: upload a buffer to Cloudinary and return secure_url
const uploadToCloudinary = (buffer, folder, resourceType = 'auto') =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, resource_type: resourceType },
      (err, result) => (err ? reject(err) : resolve(result.secure_url))
    );
    streamifier.createReadStream(buffer).pipe(stream);
  });

// ── GET all books (public) ────────────────────────────────
// Without ?page the full catalogue is returned (existing behaviour).
// Optional: ?page=1&limit=24&search=dbms&category=General&sort=az|za|low|high
const SORTS = { az: { title: 1 }, za: { title: -1 }, low: { price: 1 }, high: { price: -1 } };
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const getAllBooks = asyncHandler(async (req, res) => {
  const filter = {};
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ title: rx }, { author: rx }, { category: rx }, { description: rx }];
  }
  if (typeof req.query.category === 'string' && req.query.category) filter.category = req.query.category;
  const sort = SORTS[req.query.sort] || { createdAt: -1 };

  // Select only fields the card UI needs (never pdfFile / bookUrl)
  let query = Book.find(filter).select('title description author category price thumbnail createdAt').sort(sort).lean();

  const page = parseInt(req.query.page, 10);
  if (page > 0) {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 24, 1), 100);
    const [books, total] = await Promise.all([query.skip((page - 1) * limit).limit(limit), Book.countDocuments(filter)]);
    return res.json({ success: true, count: books.length, total, page, pages: Math.ceil(total / limit), data: books });
  }

  const books = await query;
  res.json({ success: true, count: books.length, data: books });
});

// ── GET single book ───────────────────────────────────────
// Public visitors get the product details only. The PDF / external link is
// returned to admins here, and to buyers via /api/orders/purchased.
const isAdminRequest = (req) => {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return false;
  try {
    return jwt.verify(auth.split(' ')[1], process.env.JWT_SECRET).role === 'admin';
  } catch {
    return false;
  }
};

const getBook = asyncHandler(async (req, res) => {
  const book = await Book.findById(req.params.id).lean();
  if (!book) { res.status(404); throw new Error('Book not found'); }

  if (isAdminRequest(req)) {
    res.set('Cache-Control', 'private, no-store');
    return res.json({ success: true, data: book });
  }

  const { pdfFile, bookUrl, ...publicBook } = book;
  publicBook.hasPdfFile = Boolean(pdfFile);
  publicBook.hasBookUrl = Boolean(bookUrl);
  res.json({ success: true, data: publicBook });
});

// ── ADD book (Admin) ──────────────────────────────────────
const addBook = asyncHandler(async (req, res) => {
  const { title, description, price, bookUrl } = req.body;

  if (!title || !description || !price) {
    res.status(400);
    throw new Error('Please fill all required fields (title, description, price)');
  }

  // Upload thumbnail to Cloudinary if provided
  let thumbnailUrl = '';
  if (req.files?.thumbnail?.[0]) {
    thumbnailUrl = await uploadToCloudinary(
      req.files.thumbnail[0].buffer,
      'tegronnotes/thumbnails',
      'image'
    );
  }

  // Upload PDF to Cloudinary if provided
  let pdfFileUrl = '';
  if (req.files?.pdfFile?.[0]) {
    pdfFileUrl = await uploadToCloudinary(
      req.files.pdfFile[0].buffer,
      'tegronnotes/pdfs',
      'raw'        // 'raw' tells Cloudinary to preserve the file as-is (PDF)
    );
  }

  // At least one content source required
  if (!pdfFileUrl && !bookUrl) {
    res.status(400);
    throw new Error('Please provide either a PDF file or an external URL');
  }

  const book = await Book.create({
    title,
    description,
    price: Number(price),
    author: req.body.author || '-',
    category: req.body.category || 'General',
    bookUrl: bookUrl || '',
    thumbnail: thumbnailUrl,
    pdfFile: pdfFileUrl,
    addedBy: req.user._id,
  });

  res.status(201).json({ success: true, data: book });
});

// ── UPDATE book (Admin) ───────────────────────────────────
const updateBook = asyncHandler(async (req, res) => {
  const book = await Book.findById(req.params.id);
  if (!book) { res.status(404); throw new Error('Book not found'); }

  const { title, description, price, author, category, bookUrl } = req.body;

  // Re-upload thumbnail only if a new file was sent
  let thumbnailUrl = book.thumbnail;
  if (req.files?.thumbnail?.[0]) {
    thumbnailUrl = await uploadToCloudinary(
      req.files.thumbnail[0].buffer,
      'tegronnotes/thumbnails',
      'image'
    );
  }

  // Re-upload PDF only if a new file was sent
  let pdfFileUrl = book.pdfFile;
  if (req.files?.pdfFile?.[0]) {
    pdfFileUrl = await uploadToCloudinary(
      req.files.pdfFile[0].buffer,
      'tegronnotes/pdfs',
      'raw'
    );
  }

  const updated = await Book.findByIdAndUpdate(
    req.params.id,
    {
      title: title || book.title,
      description: description || book.description,
      price: price ? Number(price) : book.price,
      author: author || book.author,
      category: category || book.category,
      bookUrl: bookUrl !== undefined ? bookUrl : book.bookUrl,
      thumbnail: thumbnailUrl,
      pdfFile: pdfFileUrl,
    },
    { new: true, runValidators: true }
  );

  res.json({ success: true, data: updated });
});

// ── DELETE book (Admin) ───────────────────────────────────
const deleteBook = asyncHandler(async (req, res) => {
  const book = await Book.findById(req.params.id);
  if (!book) { res.status(404); throw new Error('Book not found'); }
  await book.deleteOne();
  res.json({ success: true, message: 'Book deleted successfully' });
});

module.exports = { getAllBooks, getBook, addBook, updateBook, deleteBook, uploadFields };