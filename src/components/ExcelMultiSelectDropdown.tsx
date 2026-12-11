import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';

export interface DropdownOption {
  value: string;
  label: string;
  count?: number;
  italic?: boolean;
  keywords?: string;
  badge?: string;
}

interface ExcelMultiSelectDropdownProps {
  label?: string;
  options: DropdownOption[];
  selectedValues: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  selectedPrefix?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  menuWidthClass?: string;
}

export const ExcelMultiSelectDropdown: React.FC<ExcelMultiSelectDropdownProps> = ({
  label,
  options,
  selectedValues,
  onChange,
  placeholder = 'ทั้งหมด (คลิกเพื่อเลือก)',
  selectedPrefix,
  searchable = false,
  searchPlaceholder = 'ค้นหา...',
  menuWidthClass = 'left-0 right-0'
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      opt =>
        opt.label.toLowerCase().includes(q) ||
        (opt.keywords ? opt.keywords.toLowerCase().includes(q) : false)
    );
  }, [options, query]);

  const toggleVal = (val: string) => {
    onChange(selectedValues.includes(val) ? selectedValues.filter(v => v !== val) : [...selectedValues, val]);
  };

  const summaryText = useMemo(() => {
    if (selectedValues.length === 0) return placeholder;
    if (selectedValues.length === 1) {
      const found = options.find(o => o.value === selectedValues[0]);
      return found ? found.label : selectedValues[0];
    }
    return selectedPrefix
      ? `${selectedPrefix} (${selectedValues.length})`
      : `เลือกแล้ว ${selectedValues.length} รายการ`;
  }, [selectedValues, options, placeholder, selectedPrefix]);

  const hasSelection = selectedValues.length > 0;

  return (
    <div ref={containerRef} className="relative">
      {label && <label className="block text-[11px] font-bold text-slate-700 mb-1">{label}</label>}
      <button
        type="button"
        onClick={() => setOpen(prev => !prev)}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs transition text-left cursor-pointer ${
          hasSelection
            ? 'bg-emerald-50/80 border-emerald-400 text-emerald-950 font-semibold'
            : 'bg-slate-50 hover:bg-white border-slate-200 text-slate-700 font-medium'
        }`}
      >
        <span className="truncate">{summaryText}</span>
        <div className="flex items-center gap-1 shrink-0">
          {hasSelection && (
            <span className="px-1.5 py-0.2 rounded-full bg-emerald-600 text-white text-[10px] font-bold tabular-nums">
              {selectedValues.length}
            </span>
          )}
          <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {open && (
        <div
          className={`absolute ${menuWidthClass} mt-1.5 z-40 bg-white rounded-2xl shadow-xl border border-slate-200 p-2.5 space-y-2`}
        >
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100 text-[11px]">
            <button
              type="button"
              onClick={() => onChange(options.map(o => o.value))}
              className="text-emerald-700 font-bold hover:underline cursor-pointer"
            >
              เลือกทั้งหมด
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-slate-500 hover:text-rose-600 font-semibold cursor-pointer"
            >
              ล้างที่เลือก
            </button>
          </div>

          {searchable && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:bg-white focus:outline-hidden"
              />
            </div>
          )}

          <div className="max-h-56 overflow-y-auto space-y-0.5 pr-0.5">
            {filteredOptions.length === 0 ? (
              <div className="py-3 text-center text-[11px] text-slate-400">ไม่พบรายการที่ค้นหา</div>
            ) : (
              filteredOptions.map(opt => {
                const checked = selectedValues.includes(opt.value);
                return (
                  <label
                    key={opt.value}
                    className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer transition ${
                      checked
                        ? 'bg-emerald-50 text-emerald-900 font-semibold'
                        : opt.italic
                        ? 'hover:bg-slate-50 text-slate-500 italic'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleVal(opt.value)}
                        className="w-3.5 h-3.5 rounded-sm border-slate-300 text-emerald-600 shrink-0"
                      />
                      <span className="truncate" title={opt.keywords || opt.label}>
                        {opt.label}
                      </span>
                    </span>
                    <span className="flex items-center gap-1 shrink-0">
                      {opt.badge && (
                        <span className="px-1.5 py-0.2 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold">
                          {opt.badge}
                        </span>
                      )}
                      {opt.count !== undefined && (
                        <span className="text-[11px] text-slate-400 tabular-nums">({opt.count})</span>
                      )}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
