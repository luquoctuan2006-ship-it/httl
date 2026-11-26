import React from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg';
  headerClassName?: string;
  scrollable?: boolean;
  hideHeader?: boolean;
  children: React.ReactNode;
}

const MAX_WIDTH_CLASSES: Record<NonNullable<ModalProps['maxWidth']>, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
};

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  maxWidth = 'md',
  headerClassName = 'bg-white text-zinc-900 border-b border-zinc-200',
  scrollable = false,
  hideHeader = false,
  children,
}) => {
  if (!isOpen) return null;
  const isDarkHeader = headerClassName.includes('text-white');

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/45 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div
        className={`bg-white text-zinc-900 rounded-2xl ${MAX_WIDTH_CLASSES[maxWidth]} w-full border border-zinc-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 ${
          scrollable ? 'max-h-[92vh] flex flex-col' : ''
        }`}
      >
        {!hideHeader && (
          <div className={`px-5 py-4 flex items-center justify-between gap-3 shrink-0 ${headerClassName}`}>
            <div className="flex items-start gap-2.5 min-w-0">
              {icon && (
                <span className={`mt-0.5 shrink-0 ${isDarkHeader ? 'text-teal-300' : 'text-teal-700'}`}>
                  {icon}
                </span>
              )}
              <div className="min-w-0">
                <h3 className="text-sm font-bold tracking-tight">{title}</h3>
                {subtitle && (
                  <p className={`text-xs mt-0.5 leading-snug ${isDarkHeader ? 'text-zinc-300' : 'text-zinc-500'}`}>
                    {subtitle}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng hộp thoại"
              className={`p-1.5 rounded-lg transition cursor-pointer shrink-0 ${
                isDarkHeader
                  ? 'text-zinc-300 hover:text-white hover:bg-white/10'
                  : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
};

interface ModalFooterProps {
  cancelLabel?: string;
  onCancel: () => void;
  submitLabel: React.ReactNode;
  submitType?: 'submit' | 'button';
  onSubmitClick?: () => void;
  disabled?: boolean;
  cancelDisabled?: boolean;
  submitVariant?: 'teal' | 'rose' | 'blue' | 'red';
  bordered?: boolean;
  align?: 'end' | 'center';
}

export const ModalFooter: React.FC<ModalFooterProps> = ({
  cancelLabel = 'Hủy',
  onCancel,
  submitLabel,
  submitType = 'submit',
  onSubmitClick,
  disabled = false,
  cancelDisabled = false,
  submitVariant = 'teal',
  bordered = true,
  align = 'end',
}) => {
  const submitClasses =
    submitVariant === 'rose' || submitVariant === 'red'
      ? 'bg-rose-600 hover:bg-rose-700'
      : 'bg-teal-700 hover:bg-teal-800';

  return (
    <div
      className={`${bordered ? 'pt-3 border-t border-zinc-200' : 'pt-2'} flex items-center ${
        align === 'center' ? 'justify-center' : 'justify-end'
      } gap-2`}
    >
      <button
        type="button"
        onClick={onCancel}
        disabled={cancelDisabled}
        className="h-9 px-4 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0 transition"
      >
        {cancelLabel}
      </button>
      <button
        type={submitType}
        onClick={onSubmitClick}
        disabled={disabled}
        className={`h-9 px-4 ${submitClasses} text-white rounded-xl text-xs font-semibold transition disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0`}
      >
        {submitLabel}
      </button>
    </div>
  );
};
