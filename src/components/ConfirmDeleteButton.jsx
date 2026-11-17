import React, { useState, useRef, useEffect } from 'react';
import {
  Trash2,
  Check
} from 'lucide-react';

// Dynamic In-App Delete Confirmation Button (tick / confirm? on second click, zero browser popups)
export function ConfirmDeleteButton({ 
  onConfirm, 
  title = "Delete", 
  confirmTitle = "Click tick to confirm deletion",
  className = "p-1.5 rounded-lg bg-neutral-900 hover:bg-red-500/20 text-neutral-500 hover:text-red-400 transition",
  confirmClassName = "p-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white transition animate-pulse shadow-md shadow-red-950",
  iconSize = 13,
  showText = false,
  confirmText = "Confirm?",
  defaultText = "Delete",
  timeoutMs = 4000,
  children
}) {
  const [isConfirming, setIsConfirming] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = (e) => {
    e.preventDefault();
    e.stopPropagation();

    if (isConfirming) {
      if (timerRef.current) clearTimeout(timerRef.current);
      setIsConfirming(false);
      onConfirm();
    } else {
      setIsConfirming(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setIsConfirming(false);
      }, timeoutMs);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      title={isConfirming ? confirmTitle : title}
      aria-label={isConfirming ? confirmTitle : title}
      className={isConfirming ? confirmClassName : className}
    >
      {isConfirming ? (
        showText || children ? (
          <span className="flex items-center gap-1.5 font-bold text-xs">
            <Check size={iconSize} className="stroke-[3]" />
            <span>{confirmText}</span>
          </span>
        ) : (
          <Check size={iconSize} className="stroke-[3]" />
        )
      ) : children ? (
        children
      ) : showText ? (
        <span className="flex items-center gap-1.5 font-medium text-xs">
          <Trash2 size={iconSize} />
          <span>{defaultText}</span>
        </span>
      ) : (
        <Trash2 size={iconSize} />
      )}
    </button>
  );
}
