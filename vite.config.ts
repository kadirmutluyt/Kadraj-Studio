import { defineConfig } from 'vite';

export default defineConfig({
  server:{watch:{ignored:['**/.cache/**','**/.venv/**','**/src-tauri/target/**','**/test-output/**']}},
});
