import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
    // Тесты API поднимают один и тот же файл SQLite — параллельные файлы мешали бы друг другу.
    fileParallelism: false,
  },
});
