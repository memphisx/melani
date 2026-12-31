import { expect, test } from 'vitest';
import { bibliography } from '../src/services/citations';
test('formats offline BibTeX and RIS records', () => {
  const bib = '@book{book,title={Example},author={Doe, Jane},year={2024}}';
  expect(bibliography(bib, 'apa', false)[0]?.value).toContain('Doe, J. (2024)');
  expect(bibliography(bib, 'harvard1', false)[0]?.value).toContain('Doe, J.');
  expect(
    bibliography('TY  - BOOK\nTI  - Sea\nAU  - Doe, Jane\nPY  - 2023\nER  - \n', 'vancouver', true)[0]?.value,
  ).toContain('Sea');
});
