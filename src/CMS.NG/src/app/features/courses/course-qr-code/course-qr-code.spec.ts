import { ComponentFixture, TestBed } from '@angular/core/testing';
import QRCode from 'qrcode';

import {
  CourseQrCode,
  QR_CAPTION_HEIGHT,
  QR_MARGIN,
  QR_SCALE,
  courseShowUrl,
} from './course-qr-code';

const URL = 'https://www.uuu.com.tw/Course/Show/29/SEC-1';

describe('CourseQrCode', () => {
  let fixture: ComponentFixture<CourseQrCode>;

  const render = (pkid = 29, courseId = 'SEC-1'): HTMLElement => {
    fixture = TestBed.createComponent(CourseQrCode);
    fixture.componentRef.setInput('pkid', pkid);
    fixture.componentRef.setInput('courseId', courseId);
    fixture.detectChanges();
    return fixture.nativeElement;
  };
  const canvasOf = (element: HTMLElement) => element.querySelector('canvas')!;

  /** True when every module of `text`'s QR code matches the canvas pixel at its centre. */
  const canvasEncodes = (canvas: HTMLCanvasElement, text: string): boolean => {
    const { size, data } = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules;
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const x = (col + QR_MARGIN) * QR_SCALE + QR_SCALE / 2;
        const y = (row + QR_MARGIN) * QR_SCALE + QR_SCALE / 2;
        const dark = pixels[(y * canvas.width + x) * 4] < 128;
        if (dark !== !!data[row * size + col]) return false;
      }
    }
    return true;
  };

  it('builds the course page URL from pkid and CourseId', () => {
    expect(courseShowUrl(29, 'SEC-1')).toBe(URL);
    expect(courseShowUrl(7, 'C#/1 x')).toBe('https://www.uuu.com.tw/Course/Show/7/C%23%2F1%20x');
  });

  it('encodes the URL from the record pkid and CourseId', () => {
    const element = render();
    const canvas = canvasOf(element);
    const side =
      (QRCode.create(URL, { errorCorrectionLevel: 'M' }).modules.size + QR_MARGIN * 2) * QR_SCALE;
    expect(canvas.width).toBe(side);
    expect(canvas.height).toBe(side + QR_CAPTION_HEIGHT);
    expect(canvasEncodes(canvas, URL)).toBeTrue();
    expect(canvasEncodes(canvas, 'https://www.uuu.com.tw/Course/Show/30/SEC-1')).toBeFalse();

    const link = element.querySelector('figcaption a')!;
    expect(link.getAttribute('href')).toBe(URL);
    expect(link.textContent!.trim()).toBe(URL);
  });

  it('redraws when the record changes', () => {
    const canvas = canvasOf(render());
    fixture.componentRef.setInput('pkid', 30);
    fixture.componentRef.setInput('courseId', 'AZ-900');
    fixture.detectChanges();
    expect(canvasEncodes(canvas, 'https://www.uuu.com.tw/Course/Show/30/AZ-900')).toBeTrue();
  });

  it('shows CourseId as the title, drawn under the code', () => {
    const fillText = spyOn(CanvasRenderingContext2D.prototype, 'fillText').and.callThrough();
    const canvas = canvasOf(render());
    expect(fillText).toHaveBeenCalledTimes(1);
    const [text, x, y] = fillText.calls.mostRecent().args;
    expect(text).toBe('SEC-1');
    expect(x).toBe(canvas.width / 2);
    expect(y).toBeGreaterThan(canvas.width - QR_MARGIN * QR_SCALE);
    expect(canvas.getAttribute('aria-label')).toBe('SEC-1 QR Code');
  });

  it('downloads the canvas as a PNG named after CourseId', async () => {
    let clicked: HTMLAnchorElement | undefined;
    spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
      clicked = this;
    });
    const element = render();
    const button = Array.from(element.querySelectorAll('button')).find((b) =>
      b.textContent!.includes('下載 QR Code'),
    )!;
    button.click();

    expect(clicked).toBeDefined();
    expect(clicked!.download).toBe('SEC-1.png');
    expect(clicked!.href).toMatch(/^data:image\/png;base64,/);

    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('not an image'));
      image.src = clicked!.href;
    });
    const canvas = canvasOf(element);
    expect(image.naturalWidth).toBe(canvas.width);
    expect(image.naturalHeight).toBe(canvas.height);
  });
});
