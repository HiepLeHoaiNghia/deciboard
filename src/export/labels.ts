import type { Language } from '../core/round-schema';

/** The fixed words of a record. Text that comes from the round (questions, options, notes) is not here. */
export type Labels = {
  status: string;
  project: string;
  branch: string;
  agent: string;
  ticket: string;
  created: string;
  section: string;
  answered: string;
  note: string;
  why: string;
  options: string;
  chosen: string;
  recommended: string;
  notAnswered: string;
  incomplete: string;
  /** What is missing: how many are answered and which ids are not. */
  missing: (answered: number, total: number, ids: string) => string;
  /** Answers that are all there but cannot be exported as they are. */
  issues: string;
  /** How many items are answered, next to the status. */
  progress: (answered: number, total: number) => string;
  diagramFailed: string;
  diagram: string;
  readOnly: string;
};

const en: Labels = {
  status: 'Status',
  project: 'Project',
  branch: 'Branch',
  agent: 'Agent',
  ticket: 'Ticket',
  created: 'Created',
  section: 'Section',
  answered: 'Answered',
  note: 'Note',
  why: 'Why',
  options: 'Options',
  chosen: 'chosen',
  recommended: 'recommended',
  notAnswered: 'Not answered',
  incomplete: 'Incomplete',
  missing: (answered, total, ids) => `${answered} of ${total} answered.${ids ? ` Not answered: ${ids}.` : ''}`,
  issues: 'Some answers conflict, lack a required note, or a revision was requested.',
  progress: (answered, total) => `${answered} of ${total} answered`,
  diagramFailed: 'The diagram could not be drawn; its source follows.',
  diagram: 'Diagram',
  readOnly: 'Read-only snapshot of the decisions as they were when this file was made. It cannot change them.'
};

const vi: Labels = {
  status: 'Trạng thái',
  project: 'Dự án',
  branch: 'Nhánh',
  agent: 'Agent',
  ticket: 'Phiếu',
  created: 'Tạo lúc',
  section: 'Nhóm',
  answered: 'Trả lời lúc',
  note: 'Ghi chú',
  why: 'Vì sao',
  options: 'Các lựa chọn',
  chosen: 'đã chọn',
  recommended: 'nên chọn',
  notAnswered: 'Chưa trả lời',
  incomplete: 'Chưa đầy đủ',
  missing: (answered, total, ids) => `Đã trả lời ${answered} trên ${total}.${ids ? ` Chưa trả lời: ${ids}.` : ''}`,
  issues: 'Có đáp án mâu thuẫn, thiếu ghi chú bắt buộc, hoặc có yêu cầu sửa lại.',
  progress: (answered, total) => `đã trả lời ${answered} trên ${total}`,
  diagramFailed: 'Không vẽ được sơ đồ; nguồn của nó ở dưới.',
  diagram: 'Sơ đồ',
  readOnly: 'Ảnh chụp chỉ đọc của các quyết định lúc tạo tệp này. Nó không thể đổi chúng.'
};

export const labelsFor = (language?: Language): Labels => (language === 'vi' ? vi : en);
