import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import fs from "fs";
import { createHash } from "crypto";
import { componentTagger } from "lovable-tagger";

/**
 * Gera o `dist/sw.js` a partir de `pwa/sw.js`, com a lista FECHADA da casca.
 *
 * Roda no `closeBundle`, depois que o Vite escreveu tudo (inclusive o index.html e as
 * cópias de `public/`), e lê o que de fato está no disco: assim a lista não depende da
 * ordem em que os plugins emitem arquivos. Fica de fora tudo que pode carregar dado:
 * qualquer `.json` (a ponte e o exemplo) e os source maps. Sem dependência nova; um
 * plugin de PWA pronto traria cache em tempo de execução, que é justamente o que a
 * regra da Fase 1 proíbe para dado financeiro.
 */
function swDaCasca(): Plugin {
  let saida = "dist";
  return {
    name: "outliers-sw-da-casca",
    apply: "build",
    configResolved(c) { saida = path.resolve(c.root, c.build.outDir); },
    closeBundle() {
      const fora = (rel: string) => /\.(json|map)$/i.test(rel)
        || ["sw.js", "robots.txt", "placeholder.svg"].includes(rel);
      const arquivos: string[] = [];
      const andar = (dir: string) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const abs = path.join(dir, e.name);
          if (e.isDirectory()) andar(abs);
          else {
            const rel = path.relative(saida, abs).split(path.sep).join("/");
            if (!fora(rel)) arquivos.push(rel);
          }
        }
      };
      andar(saida);
      arquivos.sort();
      const hash = createHash("sha256");
      for (const rel of arquivos) hash.update(rel).update(fs.readFileSync(path.join(saida, rel)));
      const modelo = fs.readFileSync(path.resolve(__dirname, "pwa/sw.js"), "utf8");
      // Um marcador citado num comentário do modelo já levou a lista para o lugar errado
      // e deixou a constante crua: cada um tem que aparecer exatamente uma vez.
      for (const marca of ["__VERSAO__", "__CASCA__"]) {
        if (modelo.split(marca).length !== 2) throw new Error(`pwa/sw.js precisa de exatamente um ${marca}`);
      }
      const sw = modelo
        .replace("__VERSAO__", hash.digest("hex").slice(0, 12))
        .replace("__CASCA__", JSON.stringify(arquivos.map(rel => `/${rel}`)));
      fs.writeFileSync(path.join(saida, "sw.js"), sw);
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  // O `vite preview` serve a 4599, que guarda o dado real no navegador: abre só neste PC,
  // e não para a rede, que herdaria o "::" do server acima (ok do dono, 26/11).
  preview: {
    host: "localhost",
  },
  plugins: [react(), mode === "development" && componentTagger(), swDaCasca()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
