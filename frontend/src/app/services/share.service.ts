import { Injectable, inject } from '@angular/core';
import { ToastService } from './toast.service';

export interface ShareImageOptions {
  elementId: string;
  phone?: string | null;
  buildMessage: (imageUrl: string) => string;
  fileName: string;
  title?: string;
  backgroundColor?: string;
  successToast?: string;
}

const CLOUDINARY_UPLOAD_URL = 'https://api.cloudinary.com/v1_1/dv74qevjc/image/upload';
const CLOUDINARY_UPLOAD_PRESET = 'loans_cat';

@Injectable({
  providedIn: 'root'
})
export class ShareService {
  private toastService = inject(ToastService);

  /**
   * Normalizes a phone number for WhatsApp `wa.me` links (defaults 8-digit numbers to +506).
   */
  formatPhone(phone?: string | null): string {
    if (!phone) return '';
    let clean = phone.replace(/\D/g, '');
    if (clean.length === 8) {
      clean = '506' + clean;
    }
    return clean;
  }

  /**
   * Builds a direct `https://wa.me/` URL for a target phone number and optional prefilled message.
   */
  buildWhatsAppUrl(phone?: string | null, text?: string): string {
    const cleanPhone = this.formatPhone(phone);
    if (!cleanPhone) return '#';
    return text
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/${cleanPhone}`;
  }

  /**
   * Opens WhatsApp directly to the registered phone number without wrapping in `navigator.share({ url })`.
   */
  openWhatsAppChat(phone?: string | null, text?: string): boolean {
    const cleanPhone = this.formatPhone(phone);
    if (!cleanPhone) {
      this.toastService.error('El contacto no tiene un número de teléfono válido.');
      return false;
    }
    const url = this.buildWhatsAppUrl(cleanPhone, text);
    window.open(url, '_blank');
    return true;
  }

  /**
   * Captures a DOM element as a PNG, uploads it to Cloudinary (`loans_cat`), and opens
   * WhatsApp directly to the client's registered phone number with the image link.
   * Falls back to native file sharing, clipboard copy, or local download if upload fails.
   */
  async shareElementAsImage(options: ShareImageOptions): Promise<void> {
    const element = document.getElementById(options.elementId);
    if (!element) return;

    const html2canvas = (await import('html2canvas')).default;
    const canvas = await html2canvas(element, {
      scale: 2,
      backgroundColor: options.backgroundColor || '#121212',
      logging: false
    });

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) {
      throw new Error('Failed to create image blob');
    }

    try {
      const formData = new FormData();
      formData.append('file', blob, options.fileName);
      formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);

      const uploadRes = await fetch(CLOUDINARY_UPLOAD_URL, {
        method: 'POST',
        body: formData
      });

      if (!uploadRes.ok) {
        throw new Error('Cloudinary upload failed');
      }

      const uploadData = await uploadRes.json();
      const imageUrl: string = uploadData.secure_url;
      const message = options.buildMessage(imageUrl);

      if (this.openWhatsAppChat(options.phone, message) && options.successToast) {
        this.toastService.success(options.successToast);
      }
    } catch {
      await this.handleImageFallback(blob, canvas, options);
    }
  }

  private async handleImageFallback(
    blob: Blob,
    canvas: HTMLCanvasElement,
    options: ShareImageOptions
  ): Promise<void> {
    const file = new File([blob], options.fileName, { type: 'image/png' });

    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: options.title || 'CAT-LOAN'
        });
        return;
      } catch {
        // User cancelled or share failed; continue to clipboard/download fallback
      }
    }

    if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        this.toastService.success('Imagen copiada al portapapeles. Pégala en WhatsApp.');
        if (options.phone) {
          this.openWhatsAppChat(options.phone);
        }
        return;
      } catch {
        // Clipboard unavailable; fallback to download
      }
    }

    const link = document.createElement('a');
    link.download = options.fileName;
    link.href = canvas.toDataURL('image/png');
    link.click();
    this.toastService.success('Imagen descargada.');
  }
}
