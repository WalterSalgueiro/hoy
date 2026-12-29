const K=require('./comun.js');(async()=>{K.semilla();const b=await K.chromium.launch({executablePath:process.env.CR,args:['--headless=new','--no-sandbox']});
const p=await K.pagina(b,'movil',{serviceWorkers:'allow',permissions:['notifications'],viewport:{width:320,height:700}});
await p.context().grantPermissions(['notifications'],{origin:'http://localhost:4173'});await p.waitForTimeout(800);
K.ver('service worker registrado',await p.evaluate(async()=>!!(await navigator.serviceWorker.getRegistration())));
await p.click('[data-a="avisos"]');await p.click('#hoja-avisos [name="activo"]');await p.waitForTimeout(300);
console.log(await p.textContent('#hoja-avisos'));console.log('permiso',await p.evaluate(()=>Notification.permission));
if(await p.$('[data-probar]'))await p.click('[data-probar]');await p.waitForTimeout(500);
console.log('mostradas',await p.evaluate(async()=>(await (await navigator.serviceWorker.getRegistration()).getNotifications()).map(n=>n.title)));
K.ver('sin desborde a 320',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
await b.close();K.fin()})().catch(e=>{console.log('ERR',e.message);process.exit(1)})
