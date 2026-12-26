const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
async function load(file,context={Date,Intl,Map,Set,String,Number,Boolean,JSON,URL,URLSearchParams}){const ctx=vm.createContext(context);async function read(name){const m=new vm.SourceTextModule(fs.readFileSync(name,'utf8'),{context:ctx});await m.link(spec=>read(require('node:path').resolve(require('node:path').dirname(name),spec)));return m;}const m=await read(file);await m.evaluate();return m.namespace;}

test('daily progress handles local midnight, legacy Today tasks and explicitly excluded entries', async () => {
 const {dayProgress} = await load('src/mobileNotebook.js');
 const task = entry => ({type:'task', project:'today', entry});
 const list = [
  task({checked:true,completedAt:new Date(2026, 11, 25, 23, 59).toISOString()}),
  task({checked:true,completedAt:new Date(2026, 11, 26, 0, 1).toISOString()}),
  task({today:false}), task({date:'2026-12-27'}), task({}),
  task({date:'2026-12-26', checked:true}), {type:'note',entry:{today:true}}
 ];
 assert.deepEqual({...dayProgress(list, '2026-12-26')}, {completed:2, total:3});
 assert.deepEqual({...dayProgress(list, '2026-12-27')}, {completed:0, total:2});
});

test('Windows and LF builds produce identical password reset HTML and inline script policy', t => {
 const path = require('node:path');
 const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'todo-shell-'));
 t.after(() => fs.rmSync(root, { recursive: true, force: true }));
 fs.mkdirSync(path.join(root, 'dist'));
 const file = path.join(root, 'dist/reset-password.html');
 const source = fs.readFileSync('dist/reset-password.html', 'utf8').replace(/\r\n/g, '\n');
 const build = html => {
  fs.writeFileSync(file, html);
  require('node:child_process').execFileSync(process.execPath, [path.resolve('scripts/security-shell.cjs')], { cwd: root });
  return fs.readFileSync(file, 'utf8');
 };
 const expected = build(source);
 assert.match(expected, /script-src 'self' 'sha256-/);
 assert.equal(build(source.replace(/\n/g, '\r\n')), expected);
 assert.equal(build(expected), expected);
});

test('ambiguous dates/hours produce distinct valid options while explicit times remain unambiguous',async()=>{
 const {suggestDeadlineChoices:p}=await load('src/deadlineParser.js');const now=new Date(2026,9,11,10);
 assert.deepEqual(Array.from(p('10/12/2026 at 3pm',now),x=>x.date).sort(),['2026-10-12','2026-12-10']);
 assert.deepEqual(Array.from(p('25/12/2026',now),x=>x.date),['2026-12-25']);
 assert.deepEqual(Array.from(p('12/25/2026',now),x=>x.date),['2026-12-25']);
 assert.deepEqual(Array.from(p('tomorrow at 6',now),x=>x.time).sort(),['06:00','18:00']);
 for(const phrase of ['tomorrow at 6pm','завтра в 6 вечера','завтра в 18:00']){const r=p(phrase,now);assert.equal(r.length,1);assert.equal(r[0].time,'18:00');}
 assert.equal(p('31/02/2026',now).length,0);
});
test('renewing login refuses mismatched accounts and never installs their tokens',async()=>{
 const {renewAccountSession:renew}=await load('src/reauthentication.js');let installed=0;
 const authFor=id=>({signInWithPassword:async()=>({data:{user:{id},session:{user:{id},access_token:'test',refresh_token:'test'}}})});
 const active={setSession:async()=>{installed++;return {data:{session:{user:{id:'a'}}}};}};
 await assert.rejects(renew({temporaryAuth:authFor('b'),activeAuth:active,owner:'a',currentOwner:()=> 'a',email:'test@example.test',password:'test'}),/account_mismatch/);assert.equal(installed,0);
 await assert.rejects(renew({temporaryAuth:authFor('a'),activeAuth:active,owner:'a',currentOwner:()=> 'b',email:'test@example.test',password:'test'}),/account_mismatch/);assert.equal(installed,0);
 await renew({temporaryAuth:authFor('a'),activeAuth:active,owner:'a',currentOwner:()=> 'a',email:'test@example.test',password:'test'});assert.equal(installed,1);
});

test('short dates, named months and spaced clock expressions are recognized without inventing deadlines', async()=>{
 const {suggestDeadlineChoices:p}=await load('src/deadlineParser.js');const now=new Date(2026,9,11,17,17);
 assert.deepEqual(Array.from(p('встреча 10/12',now),x=>x.date).sort(),['2026-10-12','2026-12-10']);
 for(const phrase of ['купить машину 15 октября','15 октрября купить машину','15 October buy a car','October 15 buy a car']) assert.equal(p(phrase,now)[0]?.date,'2026-10-15',phrase);
 for(const phrase of ['в 6 00','завтра в 6 00','Tomorrow at 6 00','завтра в 6.00','завтра в 6:00']) {const r=p(phrase,now);assert.equal(r.length,1,phrase);assert.equal(r[0].time,'06:00',phrase);}
 assert.equal(p('завтра в 6 30 вечера',now)[0]?.time,'18:30');
 for(const phrase of ['31 февраля','31/02','в 6 99','в 25 00','в 6 000','Купить 6 00 яблок']) assert.equal(p(phrase,now).length,0,phrase);
 assert.equal(p('29 февраля 2028',now)[0]?.date,'2028-02-29');
 assert.equal(p('15 октября 2027',now)[0]?.date,'2027-10-15');
 assert.equal(p('10/12/27',now).length,0,'two-digit years must not become a partial date');
});

test('reauth methods follow Google, email and linked identities',async()=>{
 const {reauthenticationMethods:m}=await load('src/reauthentication.js');
 assert.equal(m({app_metadata:{providers:['google']}}).password,false);assert.equal(m({app_metadata:{providers:['google']}}).google,true);
 assert.equal(m({app_metadata:{providers:['email','google']}}).password,true);assert.equal(m({app_metadata:{providers:['email','google']}}).google,true);
 assert.equal(m({identities:[{provider:'google'}]}).google,true);assert.equal(m(null).password,true);
});
test('Google reauthentication verifies owner before installing session, including late account switch',async()=>{
 const {renewAccountFromLink:renew}=await load('src/reauthentication.js');let installed=0,current='a';
 const auth=id=>({setSession:async()=>({data:{session:{user:{id},access_token:'access',refresh_token:'refresh'}}}),getUser:async()=>({data:{user:{id}}})});
 const active={setSession:async()=>{installed++;return {data:{session:{user:{id:'a'}}}};}};
 const args={url:'todopersonal://auth-callback#access_token=access&refresh_token=refresh',activeAuth:active,owner:'a',currentOwner:()=>current};
 await assert.rejects(renew({...args,temporaryAuth:auth('b')}),/account_mismatch/);assert.equal(installed,0);
 const late=auth('a');late.getUser=async()=>{current='b';return {data:{user:{id:'a'}}};};await assert.rejects(renew({...args,temporaryAuth:late}),/account_mismatch/);assert.equal(installed,0);
 current='a';await renew({...args,temporaryAuth:auth('a')});assert.equal(installed,1);
 await assert.rejects(renew({...args,url:'todopersonal://auth-callback#type=recovery&access_token=a&refresh_token=b',temporaryAuth:auth('a')}),/invalid_callback/);assert.equal(installed,1);
 const denied=auth('a');denied.getUser=async()=>({error:new Error('offline')});await assert.rejects(renew({...args,temporaryAuth:denied}),/offline/);assert.equal(installed,1);
});
