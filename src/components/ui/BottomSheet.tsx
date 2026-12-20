import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';

interface BottomSheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function BottomSheet({ open, title, onClose, children }: BottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="kairo-sheet-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="kairo-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="kairo-sheet-handle" aria-hidden="true" />
        <div className="kairo-sheet-head">
          <h2 className="kairo-title-md">{title}</h2>
          <button
            type="button"
            className="kairo-icon-btn"
            style={{ minWidth: 36, minHeight: 36 }}
            onClick={onClose}
            aria-label="Cerrar"
          >
            <X size={16} />
          </button>
        </div>
        <div className="kairo-sheet-body">{children}</div>
      </div>
    </div>
  );
}
