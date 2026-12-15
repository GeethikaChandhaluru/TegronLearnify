import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import AdminLayout from './AdminLayout';
import Loader from '../../components/Loader';
import { addBook, updateBook, getBook } from '../../services/api';
import toast from 'react-hot-toast';

const UploadIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="16 16 12 12 8 16"/><line x1="12" y1="12" x2="12" y2="21"/>
    <path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3"/>
  </svg>
);
const CheckIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12"/>
  </svg>
);

const emptyForm = { title: '', description: '', price: '', bookUrl: '', author: '', category: '' };

export default function AddBook() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const [form, setForm]       = useState(emptyForm);
  const [thumbnail, setThumb] = useState(null);
  const [pdfFile, setPdf]     = useState(null);
  const [pdfMode, setPdfMode] = useState('upload');
  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSub]  = useState(false);
  const thumbRef = useRef();
  const pdfRef   = useRef();

  useEffect(() => {
    if (!isEdit) return;
    getBook(id)
      .then(({ data }) => {
        const b = data.data;
        setForm({
          title: b.title, description: b.description, price: b.price,
          bookUrl: b.bookUrl || '', author: b.author || '', category: b.category || '',
        });
        if (b.bookUrl && !b.pdfFile) setPdfMode('url');
      })
      .catch(() => { toast.error('Book not found'); navigate('/admin/books'); })
      .finally(() => setLoading(false));
  }, [id, isEdit, navigate]);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (pdfMode === 'upload' && !pdfFile && !isEdit) {
      toast.error('Please upload a PDF file or switch to URL mode'); return;
    }
    if (pdfMode === 'url' && !form.bookUrl) {
      toast.error('Please enter a book URL'); return;
    }

    setSub(true);
    try {
      const fd = new FormData();
      fd.append('title',       form.title);
      fd.append('description', form.description);
      fd.append('price',       form.price);
      fd.append('author',      form.author || '-');
      fd.append('category',    form.category || 'General');
      fd.append('bookUrl',     pdfMode === 'url' ? form.bookUrl : '');
      if (thumbnail) fd.append('thumbnail', thumbnail);
      if (pdfMode === 'upload' && pdfFile) fd.append('pdfFile', pdfFile);

      if (isEdit) {
        await updateBook(id, fd);
        toast.success('Book updated!');
      } else {
        await addBook(fd);
        toast.success('Book added!');
        setForm(emptyForm); setThumb(null); setPdf(null);
      }
      navigate('/admin/books');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save book');
    } finally { setSub(false); }
  };

  if (loading) return <AdminLayout><Loader /></AdminLayout>;

  return (
    <AdminLayout>
      <div className="admin-page-title">{isEdit ? 'Edit Book' : 'Add New Book'}</div>
      <div className="admin-page-subtitle">
        {isEdit ? 'Update book details below.' : 'Fill in the details to add a new book to the store.'}
      </div>

      <div className="form-card">
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Book Title</label>
            <input name="title" value={form.title} onChange={handleChange} required placeholder="Enter book title" />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Author</label>
              <input name="author" value={form.author} onChange={handleChange} placeholder="Author name" />
            </div>
            <div className="form-group">
              <label>Category</label>
              <input name="category" value={form.category} onChange={handleChange} placeholder="e.g. Programming" />
            </div>
          </div>

          <div className="form-group">
            <label>Price (INR)</label>
            <input name="price" type="number" min="0" step="0.01" value={form.price} onChange={handleChange} required placeholder="0.00 for free" />
          </div>

          <div className="form-group">
            <label>Description</label>
            <textarea name="description" value={form.description} onChange={handleChange} required placeholder="Describe this book..." rows="4" />
          </div>

          {/* Thumbnail */}
          <div className="form-group">
            <label>Cover Image (optional)</label>
            <div className="file-upload-box" onClick={() => thumbRef.current.click()}>
              <input ref={thumbRef} type="file" accept="image/*" onChange={e => setThumb(e.target.files[0])} />
              {thumbnail ? (
                <>
                  <CheckIcon />
                  <p className="selected">{thumbnail.name}</p>
                </>
              ) : (
                <>
                  <UploadIcon />
                  <p>Click to upload cover image</p>
                  <small>PNG, JPG, WEBP</small>
                </>
              )}
            </div>
          </div>

          {/* Book content */}
          <div className="form-group">
            <label>Book Content</label>
            <div className="pdf-toggle">
              <button type="button" className={`pdf-toggle-btn${pdfMode === 'upload' ? ' active' : ''}`} onClick={() => setPdfMode('upload')}>
                Upload PDF
              </button>
              <button type="button" className={`pdf-toggle-btn${pdfMode === 'url' ? ' active' : ''}`} onClick={() => setPdfMode('url')}>
                External URL
              </button>
            </div>

            {pdfMode === 'upload' ? (
              <div className="file-upload-box" onClick={() => pdfRef.current.click()}>
                <input ref={pdfRef} type="file" accept="application/pdf" onChange={e => setPdf(e.target.files[0])} />
                {pdfFile ? (
                  <>
                    <CheckIcon />
                    <p className="selected">{pdfFile.name}</p>
                  </>
                ) : (
                  <>
                    <UploadIcon />
                    <p>Click to upload PDF file</p>
                    <small>PDF files only</small>
                  </>
                )}
              </div>
            ) : (
              <input name="bookUrl" value={form.bookUrl} onChange={handleChange} type="url" placeholder="https://drive.google.com/..." />
            )}
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: 6 }}>
              Upload a PDF or enter an external URL (Google Drive, etc.)
            </p>
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : isEdit ? 'Update Book' : 'Add Book'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => navigate('/admin/books')}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </AdminLayout>
  );
}
