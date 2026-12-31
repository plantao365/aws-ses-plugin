import { describe, expect, it } from "vitest";
import { inlineImages, PREVIEW_CSP } from "./preview.js";

const logo = { cid: "logo@plantao365", contentType: "image/png", content: "cG5n" };

describe("inlineImages", () => {
  it("troca o cid da imagem anexada por data:", () => {
    expect(inlineImages('<img src="cid:logo@plantao365">', [logo])).toBe(
      '<img src="data:image/png;base64,cG5n">',
    );
  });

  it("mantém referência sem anexo ou de anexo que não é imagem", () => {
    const html = '<img src="cid:outro"><img src="cid:doc">';
    const doc = { cid: "doc", contentType: "text/html", content: "eA==" };
    expect(inlineImages(html, [logo, doc])).toBe(html);
  });

  it("não embute SVG (pode conter script); mantém o cid", () => {
    const html = '<img src="cid:svg">';
    const svg = { cid: "svg", contentType: "image/svg+xml", content: "eA==" };
    expect(inlineImages(html, [svg])).toBe(html);
  });
});

describe("PREVIEW_CSP", () => {
  it("nega script por padrão e libera imagem/estilo", () => {
    expect(PREVIEW_CSP).toContain("default-src 'none'");
    expect(PREVIEW_CSP).toContain("img-src data:");
    expect(PREVIEW_CSP).not.toContain("script-src");
  });
});
