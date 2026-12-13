/* pdfmake ships no TypeScript types; the PDF module uses this small surface only (0.3.15, browser build). */
declare module 'pdfmake/build/pdfmake.min.js' {
  interface PdfOutput {
    getBlob(): Promise<Blob>;
  }
  interface PdfMakeBrowser {
    createPdf(doc: Record<string, unknown>, options?: Record<string, unknown>): PdfOutput;
    setFonts(fonts: Record<string, Record<string, unknown>>): void;
    setUrlAccessPolicy(fn: ((url: string) => boolean) | undefined): void;
    setUrlResourceCaching(on: boolean): void;
    clearTableLayouts(): void;
  }
  const pdfMake: PdfMakeBrowser;
  export default pdfMake;
}
