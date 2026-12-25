import reference0417 from '../../data/reference/0417.json';
import reference0450 from '../../data/reference/0450.json';
import reference0500 from '../../data/reference/0500.json';
import reference0520 from '../../data/reference/0520.json';
import reference0530 from '../../data/reference/0530.json';
import reference0580 from '../../data/reference/0580.json';
import reference0607 from '../../data/reference/0607.json';
import reference0610 from '../../data/reference/0610.json';
import reference0620 from '../../data/reference/0620.json';
import reference0625 from '../../data/reference/0625.json';
import type { SubjectCode } from '../types';
import type { PaperSpec } from './sets';

/**
 * Facts and patterns from the reference analysis (data/reference/<subject>.json): paper
 * structures, topic weights and published grade thresholds. Never question text.
 */
export interface GradeThresholds {
  source: string;
  /** By paper code: the paper's max mark and the minimum raw mark per grade. */
  papers: Record<string, { max: number; grades: Record<string, number> }>;
}

export interface SubjectReference {
  subject: SubjectCode;
  syllabus: string;
  papers: PaperSpec[];
  commandWords: string[];
  topicWeights: Record<string, number>;
  gradeThresholds?: GradeThresholds;
}

const REFERENCES: Partial<Record<SubjectCode, SubjectReference>> = {
  '0417': reference0417 as unknown as SubjectReference,
  '0450': reference0450 as unknown as SubjectReference,
  '0500': reference0500 as unknown as SubjectReference,
  '0520': reference0520 as unknown as SubjectReference,
  '0530': reference0530 as unknown as SubjectReference,
  '0580': reference0580 as unknown as SubjectReference,
  '0607': reference0607 as unknown as SubjectReference,
  '0610': reference0610 as unknown as SubjectReference,
  '0620': reference0620 as unknown as SubjectReference,
  '0625': reference0625 as unknown as SubjectReference,
};

const GRADE_ORDER = ['A*', 'A', 'B', 'C', 'D', 'E', 'F', 'G'];

export function subjectReference(subject: SubjectCode): SubjectReference | null {
  return REFERENCES[subject] ?? null;
}

/** Estimated grade for a percentage on a paper, from that paper's published thresholds (null if none). */
export function estimateGrade(subject: SubjectCode, paperCode: string | undefined, percent: number): string | null {
  const paper = paperCode ? REFERENCES[subject]?.gradeThresholds?.papers[paperCode] : undefined;
  if (!paper) return null;
  const raw = (percent / 100) * paper.max;
  for (const grade of GRADE_ORDER) {
    const min = paper.grades[grade];
    if (min !== undefined && raw >= min) return grade;
  }
  return 'U';
}

/**
 * A grade only means something on a full-length paper: built within 3 marks of the real
 * total. Returns null for shorter papers and papers without published thresholds.
 */
export function gradeForPaper(subject: SubjectCode, paperCode: string | undefined, awarded: number, paperMarks: number | null): string | null {
  const paper = paperCode ? REFERENCES[subject]?.gradeThresholds?.papers[paperCode] : undefined;
  if (!paper || paperMarks == null || paperMarks <= 0 || paperMarks < paper.max - 3) return null;
  return estimateGrade(subject, paperCode, (100 * awarded) / paperMarks);
}
