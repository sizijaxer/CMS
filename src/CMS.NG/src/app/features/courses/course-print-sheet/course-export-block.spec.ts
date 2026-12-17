import { Course } from '../../../core/models/course';
import { courseExportBlock } from './course-export-block';

describe('courseExportBlock', () => {
  const course = {
    publishStatus: { pkid: 2, description: '上架中' },
    scheduleOn: '2026-01-05',
    scheduleOff: '2026-12-31',
  } as Course;

  it('allows a course on sale, on its first and last day too', () => {
    for (const today of ['2026-01-05', '2026-06-01', '2026-12-31']) {
      expect(courseExportBlock(course, today)).toBeNull();
    }
  });

  it('names the status of a course that is not 上架中, before looking at its dates', () => {
    const draft = { ...course, publishStatus: { pkid: 1, description: '草稿' } };
    expect(courseExportBlock(draft, '2027-01-01')).toBe(
      '上架狀態為「草稿」，不是「上架中」，無法匯出。請洽課程資料管理人員。',
    );
  });

  it('names the date of a course that is not on sale yet, or no longer', () => {
    expect(courseExportBlock(course, '2026-01-04')).toBe(
      '上架日期 2026/01/05 尚未到，無法匯出。請於上架後再匯出，或洽課程資料管理人員。',
    );
    expect(courseExportBlock(course, '2027-01-01')).toBe(
      '已過下架日期 2026/12/31，無法匯出。請洽課程資料管理人員。',
    );
  });
});
