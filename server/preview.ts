export interface InlineAttachment {
  /** Conteúdo em base64, como fica gravado. */
  content: string;
  contentType: string;
  cid: string;
}

/**
 * O navegador não resolve `cid:` fora de um cliente de e-mail: na prévia, cada referência a uma
 * imagem anexada vira `data:`. Referência sem anexo de imagem fica como está.
 */
export function inlineImages(html: string, attachments: InlineAttachment[]): string {
  return html.replace(/cid:([^"'\s)>]+)/g, (reference, cid: string) => {
    const image = attachments.find((a) => a.cid === cid && a.contentType.startsWith("image/"));
    return image ? `data:${image.contentType};base64,${image.content}` : reference;
  });
}
