import { useEffect, useId, useRef, useState } from "react";

export type SelectOption = string | { value: string; label: string };

interface SelectMenuProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  placeholder?: string;
  className?: string;
  compact?: boolean;
}

function normalize(opt: SelectOption): { value: string; label: string } {
  return typeof opt === "string" ? { value: opt, label: opt } : opt;
}

export function SelectMenu({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder = "Select…",
  className = "",
  compact = false,
}: SelectMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listboxId = useId();

  const items = options.map(normalize);
  const selected = items.find((item) => item.value === value);
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(0, items.findIndex((item) => item.value === value))
  );

  useEffect(() => {
    if (!open) return;
    const idx = items.findIndex((item) => item.value === value);
    setActiveIndex(idx >= 0 ? idx : 0);

    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open, value, items.length]);

  const choose = (nextValue: string) => {
    onChange(nextValue);
    setOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) {
              setOpen(true);
            } else {
              setActiveIndex((prev) =>
                e.key === "ArrowDown"
                  ? (prev + 1) % Math.max(1, items.length)
                  : (prev - 1 + items.length) % Math.max(1, items.length)
              );
            }
          } else if (e.key === "Enter" && open) {
            e.preventDefault();
            const item = items[activeIndex];
            if (item) choose(item.value);
          }
        }}
        className={`w-full flex items-center justify-between gap-2 text-left border transition-all cursor-pointer ${
          compact ? "rounded-[8px] px-2.5 py-1.5 text-xs" : "rounded-[12px] px-3 py-2 text-xs"
        }`}
        style={{
          backgroundColor: "#FFFFFF",
          borderColor: open ? "#3730A3" : "#E2E8F0",
          color: selected ? "#0F172A" : "#64748B",
          boxShadow: open ? "0 0 0 3px rgba(55, 48, 163, 0.12)" : "none",
        }}
      >
        <span className="truncate font-medium">{selected ? selected.label : placeholder}</span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        >
          <path
            d="M3 4.5L6 7.5L9 4.5"
            stroke="#475569"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="select-menu-popover absolute left-0 right-0 z-50 mt-1.5 max-h-60 overflow-auto rounded-[12px] border p-1"
          style={{
            backgroundColor: "rgba(255, 255, 255, 0.96)",
            backdropFilter: "blur(16px)",
            WebkitBackdropFilter: "blur(16px)",
            borderColor: "#E2E8F0",
            boxShadow: "0 16px 36px -8px rgba(15, 23, 42, 0.16), 0 0 0 1px rgba(15, 23, 42, 0.03)",
          }}
        >
          {items.map((item, idx) => {
            const isSelected = item.value === value;
            const isActive = idx === activeIndex;
            return (
              <li
                key={item.value}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => choose(item.value)}
                className="flex items-center justify-between gap-2 rounded-[8px] px-2.5 py-2 text-xs cursor-pointer transition-colors"
                style={{
                  backgroundColor: isSelected || isActive ? "#EEF2FF" : "transparent",
                  color: isSelected ? "#3730A3" : isActive ? "#1E293B" : "#334155",
                  fontWeight: isSelected ? 600 : 500,
                }}
              >
                <span className="truncate">{item.label}</span>
                {isSelected && (
                  <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true" className="shrink-0">
                    <path
                      d="M3 7.5 5.6 10 11 4"
                      stroke="#059669"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
