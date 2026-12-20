// Fails if a text is missing in a language or if its translations have different placeholders, and names it.
import { globSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const languages = ['en', 'de'];
const problems = [];

const read = (file) => {
  try {
    return JSON.parse(readFileSync(join(web, file), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    problems.push(`${file}: the file is missing`);
    return undefined;
  }
};
const placeholders = (text) =>
  [
    ...new Set(
      Array.from(text.matchAll(/{{\s*(\w+)\s*}}/g), ([, name]) => name),
    ),
  ]
    .sort()
    .join(', ');

const folders = new Set(
  globSync('{apps,libs}/**/translations/*.json', { cwd: web }).map(dirname),
);
for (const folder of [...folders].sort()) {
  const files = languages
    .map((language) => join(folder, `${language}.json`))
    .map((file) => ({ file, texts: read(file) }))
    .filter(({ texts }) => texts);

  for (const key of new Set(files.flatMap(({ texts }) => Object.keys(texts)))) {
    const translated = files.filter(({ file, texts }) => {
      const exists = typeof texts[key] === 'string' && texts[key].trim() !== '';
      if (!exists) problems.push(`${file}: "${key}" is missing`);
      return exists;
    });
    const used = translated.map(({ texts }) => placeholders(texts[key]));
    if (new Set(used).size > 1) {
      problems.push(
        `${folder}: "${key}" has different placeholders: ${used.map((names) => names || 'none').join(' / ')}`,
      );
    }
  }
}

if (folders.size === 0) problems.push('No translation files found');
if (problems.length > 0) {
  console.error(
    `${problems.join('\n')}\n\nEvery text needs ${languages.join(' and ')}.`,
  );
  process.exit(1);
}
console.log(`Translations are complete (${languages.join(', ')}).`);
