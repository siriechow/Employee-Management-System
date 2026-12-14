const {chromium}=require(process.env.PW||'playwright');
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true});
 try{
 const p=await b.newPage();p.setDefaultTimeout(5000);
 p.on('pageerror',e=>console.log(e.message));
 await p.goto(process.env.BASE||'http://127.0.0.1:8787/');
 await p.fill('[name=username]','admin');
 await p.fill('[name=password]',require('fs').readFileSync('admin.local','utf8').trim());
 await p.click('#login button');
 await p.waitForSelector('article');
 for(const name of ['Employees','Departments','Attendance','Leave','Payroll','Activity']){
   await p.locator('nav button',{hasText:name}).click();
   await p.waitForSelector('#results');
 }
 await p.locator('nav button',{hasText:'Employees'}).click();
 const download=p.waitForEvent('download');
 await p.locator('.tools button',{hasText:'Excel'}).click();
 const workbook=await download;
 if(process.env.EXPORT_TEST)await workbook.saveAs(process.env.EXPORT_TEST);
 await p.click('#actions button');
 await p.waitForSelector('dialog [name=email]');
 await p.keyboard.press('Escape');
 await p.locator('aside button',{hasText:'Sign out'}).click();
 await p.waitForSelector('#login');
 console.log('Browser passed');
 }finally{await b.close()}
})();

