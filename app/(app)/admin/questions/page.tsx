import type { Metadata } from 'next';
import { QuestionReview } from '@/components/admin/QuestionReview';

export const metadata: Metadata = { title: 'Question review' };

export default function QuestionReviewPage() {
  return <QuestionReview />;
}
