export interface InlineAttachment {
  /** Conteúdo em base64, como fica gravado. */
  content: string;
  contentType: string;
  cid: string;
}

/**
 * CSP de defesa-em-profundidade da prévia: além do `sandbox=""` do iframe, nega script, objeto e
 * frame mesmo que o sandbox regrida. Imagens e estilos ficam liberados para não quebrar o visual.
 */
export const PREVIEW_CSP =
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: https: http:; style-src \'unsafe-inline\'; font-src data: https: http:">';

/** SVG embute script; na prévia nunca é transformado em `data:` (o sandbox barra, isto é a 2ª linha). */
const isInlineImage = (contentType: string) =>
  contentType.startsWith("image/") && contentType.toLowerCase() !== "image/svg+xml";

/**
 * O navegador não resolve `cid:` fora de um cliente de e-mail: na prévia, cada referência a uma
 * imagem anexada vira `data:`. Referência sem anexo de imagem (ou de SVG) fica como está.
 */
export function inlineImages(html: string, attachments: InlineAttachment[]): string {
  return html.replace(/cid:([^"'\s)>]+)/g, (reference, cid: string) => {
    const image = attachments.find((a) => a.cid === cid && isInlineImage(a.contentType));
    return image ? `data:${image.contentType};base64,${image.content}` : reference;
  });
}
