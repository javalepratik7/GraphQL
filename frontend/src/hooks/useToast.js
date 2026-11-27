// src/hooks/useToast.js
// const toast = useToast();  toast.show('Saved'),  toast.show('Offline', 'error')
import { useContext } from 'react';
import { ToastContext } from '../context/toastContext.js';

export function useToast() {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error('useToast() must be used inside <ToastProvider>');
  return toast;
}
