import { describe, expect, it } from "vitest";
import { inlineImages } from "./preview.js";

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
});
