import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  input,
  viewChild,
} from '@angular/core';
import { ButtonModule } from 'primeng/button';
import QRCode from 'qrcode';

/** Pixels per QR module, quiet-zone width in modules, and the caption band under the code. */
export const QR_SCALE = 6;
export const QR_MARGIN = 4;
export const QR_CAPTION_HEIGHT = 40;

/** The public course page the QR code points to. */
export function courseShowUrl(pkid: number, courseId: string): string {
  return `https://www.uuu.com.tw/Course/Show/${pkid}/${encodeURIComponent(courseId)}`;
}

/** QR code for the course's public page, with the CourseId drawn under it, downloadable as PNG. */
@Component({
  selector: 'app-course-qr-code',
  imports: [ButtonModule],
  templateUrl: './course-qr-code.html',
  styleUrl: './course-qr-code.scss',
})
export class CourseQrCode {
  readonly pkid = input.required<number>();
  readonly courseId = input.required<string>();

  protected readonly url = computed(() => courseShowUrl(this.pkid(), this.courseId()));
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  constructor() {
    afterRenderEffect(() => this.draw(this.canvas().nativeElement, this.url(), this.courseId()));
  }

  /** Saves the canvas, caption included, as `{CourseId}.png`. */
  download(): void {
    const link = document.createElement('a');
    link.href = this.canvas().nativeElement.toDataURL('image/png');
    link.download = `${this.courseId()}.png`;
    link.click();
  }

  private draw(canvas: HTMLCanvasElement, url: string, title: string): void {
    const { size, data } = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
    const side = (size + QR_MARGIN * 2) * QR_SCALE;
    canvas.width = side;
    canvas.height = side + QR_CAPTION_HEIGHT;

    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#000';
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        if (data[row * size + col]) {
          context.fillRect(
            (col + QR_MARGIN) * QR_SCALE,
            (row + QR_MARGIN) * QR_SCALE,
            QR_SCALE,
            QR_SCALE,
          );
        }
      }
    }

    context.font = "600 20px 'Segoe UI', 'Microsoft JhengHei', sans-serif";
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(title, side / 2, side - QR_SCALE * 2 + QR_CAPTION_HEIGHT / 2, side - 16);
  }
}
