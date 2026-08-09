import { defineConfig } from 'vite';

export default defineConfig({
  // The game is normally served from a subdirectory, not a domain root. Without
  // this, Vite emits absolute /assets/... URLs that resolve against the domain
  // root and 404.
  //
  // Read from the environment so no particular deploy path is baked into the
  // repo — deploy.sh passes it through from deploy.env. The default is the
  // subdirectory name, so a bare `npm run build` still produces something
  // deployable and `npm run dev` is unaffected either way.
  base: process.env.BASE_PATH || '/gemwing/',
});
