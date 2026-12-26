import { describe, expect, it } from 'vitest';
import { cleanSyllabusText, groundingCheck, mergeUnits, splitIntoParts } from '../src/services/syllabus.service.js';

describe('syllabus analysis helpers', () => {
  it('drops page headers and footers that repeat on most pages, keeping the content', () => {
    const page = (n) =>
      [`Unit ${n}`, 'Natural', 'Language', 'Processing', `Session: Activity ${n}`, 'Practical', 'Evaluation', `417 - Artificial Intelligence    Page ${n} of 4`].join('\n');
    const cleaned = cleanSyllabusText([1, 2, 3, 4].map(page));
    expect(cleaned).not.toMatch(/Page \d of 4/);
    // Unit headings at the top of every page, and words that repeat inside the pages, stay.
    expect(cleaned.split('\n\n')).toEqual([1, 2, 3, 4].map((n) => page(n).split('\n').slice(0, -1).join('\n')));

    // A single string (a .txt or .docx syllabus) or a single page is left as it is.
    const text = [1, 2, 3].map((n) => `Page ${n}\nUnit ${n}: Topic ${n}`).join('\n');
    expect(cleanSyllabusText(text)).toBe(text);
    expect(cleanSyllabusText([text])).toBe(text);
  });

  it('splits long text into parts within the budget, starting a part at a unit heading where it can', () => {
    const units = Array.from({ length: 12 }, (_, i) => `Unit ${i + 1}: Chapter ${i + 1}\n${'topic words, '.repeat(8).trim()}`);
    const text = units.join('\n');
    const parts = splitIntoParts(text, 400);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(400);
    for (const p of parts) expect(p).toMatch(/^Unit \d+:/);
    expect(parts.join('\n')).toBe(text);
    expect(splitIntoParts('short syllabus', 400)).toEqual(['short syllabus']);
    // A single line longer than the budget is cut rather than sent whole.
    expect(splitIntoParts('x'.repeat(900), 400).map((p) => p.length)).toEqual([400, 400, 100]);

    // Breaking at the first heading past 75% would need three requests here; two are enough.
    const uneven = ['Unit 1', 'a'.repeat(110), 'Unit 2', 'b'.repeat(110), 'Unit 3', 'c'.repeat(20)].join('\n');
    const two = splitIntoParts(uneven, 150);
    expect(two).toHaveLength(2);
    expect(two.join('\n')).toBe(uneven);
    // The part that had to be cut does not end with the next unit's heading.
    for (const p of two) expect(p.split('\n').at(-1)).not.toMatch(/^Unit/);
  });

  it('accepts topics reworded from the syllabus and rejects topics it does not contain', () => {
    const source = `UNIT 6: Natural Language Processing (Theory)
Session: Script Bot V/s Smart Bot
Session: Text Processing ● Text Normalisation ● Bag of Words
Recap Understand to work with Jupyter Notebook, creating virtual environments, installing Python Packages.
Session: Jupyter Notebook
Basics of Images-Pixel, Resolution, Pixel value
Apply the convolution operator to process images
Statistical Data: Use Case Walk
through
Employability Skills: Unit 1 Communication Skills-II 10 hours, Unit 2 Self-Management Skills-II 10 hours`;
    const inText = groundingCheck(source);
    for (const real of [
      'Script Bot vs Smart Bot session',
      'Jupyter Notebook session',
      'Bag-of-Words',
      'Text Normalisation',
      'Recap of Jupyter Notebook, virtual environments and package installation',
      'Pixel basics',
      'Applying convolution operator',
      'Statistical Data Use-Case Walkthrough',
      'Communication Skills',
      'Resolution',
    ]) {
      expect(inText(real), real).toBe(true);
    }
    for (const invented of ['Public Speaking', 'Effective Listening', 'Time Management', 'Advanced Python Syntax', 'Data Structures in Python', 'File Handling', 'Eigenvalues', '']) {
      expect(inText(invented), invented).toBe(false);
    }
  });

  it('merges unit rows into subjects and chapters, tidying titles written in capitals', () => {
    const subjects = mergeUnits(
      [
        { subject: 'ARTIFICIAL INTELLIGENCE', chapter: 'UNIT 6: NATURAL LANGUAGE PROCESSING (THEORY)', hours: 6, difficulty: 'HARD', topics: [{ title: 'NLP APPLICATIONS', subtopics: [] }] },
        { subject: 'Artificial Intelligence', chapter: 'Unit 6 - Natural Language Processing', hours: 10, difficulty: 'HARD', topics: [{ title: 'NLP applications', subtopics: ['Chatbots'] }, { title: 'Text Normalisation', subtopics: [] }] },
      ],
      [{ name: 'Artificial Intelligence', priority: 'HIGH', difficulty: 'HARD' }]
    );
    expect(subjects).toHaveLength(1);
    expect(subjects[0]).toMatchObject({ name: 'Artificial Intelligence', priority: 'HIGH', difficulty: 'HARD' });
    expect(subjects[0].chapters).toEqual([
      {
        title: 'Unit 6: Natural Language Processing (Theory)',
        estimatedHours: 10,
        difficulty: 'HARD',
        topics: [
          { title: 'NLP Applications', difficulty: 'HARD', subtopics: ['Chatbots'] },
          { title: 'Text Normalisation', difficulty: 'HARD', subtopics: [] },
        ],
      },
    ]);
  });
});
