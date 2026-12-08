/**
 * Reference analysis (admin only, run locally):
 *
 *   npm run qbank:analyse -- --subject 0625 --dir ~/reference/0625
 *
 * Reads plain-text reference papers you have the right to use (convert PDFs first, e.g.
 * `pdftotext -layout paper.pdf`). Keep those files OUTSIDE the repo. The script stores
 * FACTS AND PATTERNS ONLY:
 *   data/reference/<subject>.analysis.json      command-word counts, mark splits, part structure
 *   data/reference/<subject>.fingerprints.json  MinHash signatures (numbers) for the similarity check
 * No question text is written anywhere. Topic weights stay in data/reference/<subject>.json.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { signature } from '../../lib/qbank/minhash';
import { COMMAND_WORDS } from '../../lib/qbank/validate';

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

function main(): void {
  const subject = flag('--subject');
  const dir = flag('--dir');
  if (!subject || !/^[0-9]{4}$/.test(subject) || !dir) {
    console.error('Usage: npm run qbank:analyse -- --subject 0625 --dir <folder of .txt papers>');
    process.exit(1);
  }
  const folder = resolve(dir.replace(/^~/, process.env.HOME ?? '~'));
  if (folder.startsWith(resolve(process.cwd()))) {
    console.error('Keep reference papers outside the repo, then point --dir at that folder.');
    process.exit(1);
  }
  if (!existsSync(folder)) {
    console.error(`No folder at ${folder}`);
    process.exit(1);
  }

  const commandWords: Record<string, number> = Object.fromEntries(COMMAND_WORDS.map((w) => [w, 0]));
  const marksPerPart: Record<string, number> = {};
  const partsPerQuestion: Record<string, number> = {};
  const fingerprints: number[][] = [];
  let papers = 0;
  let questions = 0;

  for (const name of readdirSync(folder).filter((n) => n.endsWith('.txt'))) {
    papers += 1;
    const text = readFileSync(join(folder, name), 'utf8');
    // Questions start at a line beginning with a question number ("1 ", "12 ").
    const blocks = text.split(/\n(?=\s{0,3}[0-9]{1,2}\s{1,4}\S)/).filter((block) => block.trim().length > 40);
    for (const block of blocks) {
      questions += 1;
      fingerprints.push(signature(block));
      const marks = [...block.matchAll(/\[([0-9]{1,2})\]/g)].map((m) => m[1]);
      for (const mark of marks) marksPerPart[mark] = (marksPerPart[mark] ?? 0) + 1;
      const parts = String(Math.max(1, marks.length));
      partsPerQuestion[parts] = (partsPerQuestion[parts] ?? 0) + 1;
      for (const word of COMMAND_WORDS) {
        const hits = block.match(new RegExp(`(^|[.\\n]\\s*|\\)\\s*)${word}\\b`, 'g'));
        if (hits) commandWords[word] += hits.length;
      }
    }
  }

  const out = join(process.cwd(), 'data', 'reference');
  mkdirSync(out, { recursive: true });
  writeFileSync(
    join(out, `${subject}.analysis.json`),
    `${JSON.stringify({ subject, papers, questions, commandWords, marksPerPart, partsPerQuestion, generatedAt: new Date().toISOString() }, null, 2)}\n`,
  );
  writeFileSync(join(out, `${subject}.fingerprints.json`), `${JSON.stringify(fingerprints)}\n`);
  console.log(`✓ ${papers} paper(s), ${questions} question block(s) analysed for ${subject}. Facts and fingerprints only were saved.`);
}

main();
