// Small, self-contained PDF fixture for the fictional Kelvin intake tests.
export function samplePdf(lines) {
  const escape = value => value.replace(/[^\x20-\x7e]/g, "'").replace(/[\\()]/g, '\\$&');
  const stream = 'BT /F1 12 Tf 50 750 Td 18 TL ' + lines.map((line,index) =>
    (index ? 'T* ' : '') + '(' + escape(line) + ') Tj').join(' ') + ' ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream'
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object,index) => {
    const offset = pdf.length;
    pdf += (index+1) + ' 0 obj\n' + object + '\nendobj\n';
    return offset;
  });
  pdf += 'xref\n0 6\n0000000000 65535 f \n' + offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('') +
    'trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n' + pdf.length + '\n%%EOF\n';
  return Buffer.from(pdf).toString('base64');
}
