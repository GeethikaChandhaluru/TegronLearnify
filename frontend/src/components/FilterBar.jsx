import { useState, useEffect } from 'react';

const SearchIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8"/>
    <line x1="21" y1="21" x2="16.65" y2="16.65"/>
  </svg>
);

export default function FilterBar({ onSearch, onCategory, categories = [] }) {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => onSearch(query), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const handleCat = (e) => {
    setCat(e.target.value);
    onCategory(e.target.value);
  };

  return (
    <div className="filter-bar">
      <div className="search-wrap">
        <span className="s-icon"><SearchIcon /></span>
        <input
          type="text"
          placeholder="Search books by title or author..."
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
      </div>

      {categories.length > 0 && (
        <select className="filter-select" value={cat} onChange={handleCat}>
          <option value="">All Categories</option>
          {categories.map(c => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      )}
    </div>
  );
}
