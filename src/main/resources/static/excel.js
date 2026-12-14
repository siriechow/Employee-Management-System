// Store the small Office Open XML package without compression.
function zip(files){
 const bytes=s=>new TextEncoder().encode(s);
 const u16=n=>new Uint8Array([n,n>>8]);
 const u32=n=>new Uint8Array([n,n>>8,n>>16,n>>24]);
 const local=[],directory=[];
 let offset=0,size=0;
 for(const [path,xml] of Object.entries(files)){
  const name=bytes(path),data=bytes(xml);
  let crc=-1;
  for(const byte of data){
   crc^=byte;
   for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  const common=[u16(20),u16(0),u16(0),u16(0),u16(33),u32(~crc),u32(data.length),u32(data.length),u16(name.length),u16(0)];
  local.push(u32(0x04034b50),...common,name,data);
  directory.push(u32(0x02014b50),u16(20),...common,u16(0),u16(0),u16(0),u32(0),u32(offset),name);
  offset+=30+name.length+data.length;size+=46+name.length;
 }
 const count=Object.keys(files).length;
 return new Blob([...local,...directory,u32(0x06054b50),u32(0),u16(count),u16(count),u32(size),u32(offset),u16(0)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function excel(){
 const ns='http://schemas.openxmlformats.org/',rel=ns+'officeDocument/2006/relationships',sheet=ns+'spreadsheetml/2006/main';
 const link=(type,target)=>`<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${target}"/></Relationships>`;
 const rows=[Object.values(cols),...filtered.map(r=>Object.keys(cols).map(k=>r[k]))];
 const xml=rows.map(row=>'<row>'+row.map(v=>typeof v==='number'?'<c><v>'+v+'</v></c>':'<c t="inlineStr"><is><t>'+esc(v)+'</t></is></c>').join('')+'</row>').join('');
 const file=zip({
 '[Content_Types].xml':`<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
 '_rels/.rels':link('officeDocument','xl/workbook.xml'),
 'xl/workbook.xml':`<workbook xmlns="${sheet}" xmlns:r="${rel}"><sheets><sheet name="${view}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
 'xl/_rels/workbook.xml.rels':link('worksheet','worksheets/sheet1.xml'),
 'xl/worksheets/sheet1.xml':`<worksheet xmlns="${sheet}"><cols><col min="1" max="8" width="25" customWidth="1"/></cols><sheetData>${xml}</sheetData></worksheet>`
 });
 const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=view+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
