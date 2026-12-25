const codePattern = /^[A-Z]{4}\d{3}[A-Z0-9]{0,5}$/;

export function batchCodes(query:string) {
  const parts = query.trim().toUpperCase().replace(/\b([A-Z]{4})\s+(\d{3}[A-Z0-9]{0,5})\b/g,"$1$2")
    .split(/[\s,，、;；/|]+/).filter(Boolean);
  const codes = parts.filter(p=>codePattern.test(p));
  if (parts.length < 2 || !codes.length || query.trim().startsWith("@")) return null;
  const unique = [...new Set(codes)];
  return {codes:unique, duplicates:codes.length-unique.length, invalid:parts.filter(p=>!codePattern.test(p)), tooMany:unique.length>10};
}
