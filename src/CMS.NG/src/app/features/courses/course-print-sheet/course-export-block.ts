import { Course } from '../../../core/models/course';

/** PublishStatus 上架中. A course with any other status cannot be exported. */
export const ON_SALE_STATUS_PKID = 2;

/** `yyyy-MM-dd` as `yyyy/MM/dd`. */
export const slashDate = (isoDate: string): string => isoDate.replaceAll('-', '/');

/**
 * Why the course cannot be exported as a customer PDF on `today` (`yyyy-MM-dd`), or null when it can: it must be 上架中
 * and within its dates, both included. This prevents mistakes; it is not access control.
 */
export function courseExportBlock(course: Course, today: string): string | null {
  const { publishStatus, scheduleOn, scheduleOff } = course;
  if (publishStatus.pkid !== ON_SALE_STATUS_PKID) {
    return `上架狀態為「${publishStatus.description}」，不是「上架中」，無法匯出。請洽課程資料管理人員。`;
  }
  if (today < scheduleOn) {
    return `上架日期 ${slashDate(scheduleOn)} 尚未到，無法匯出。請於上架後再匯出，或洽課程資料管理人員。`;
  }
  if (today > scheduleOff) {
    return `已過下架日期 ${slashDate(scheduleOff)}，無法匯出。請洽課程資料管理人員。`;
  }
  return null;
}
