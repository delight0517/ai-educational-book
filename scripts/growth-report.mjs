import {createSign} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
const property=process.env.GA4_PROPERTY_ID, raw=process.env.GA4_SERVICE_ACCOUNT_JSON;
if(!property||!raw){console.log('GA4 not configured; metrics unmeasured');process.exit(0)}
if(!/^\d+$/.test(property))throw Error('Invalid property ID');
const account=JSON.parse(raw);
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const unsigned=b64({alg:'RS256',typ:'JWT'})+'.'+b64({iss:account.client_email,scope:'https://www.googleapis.com/auth/analytics.readonly',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600});
const signer=createSign('RSA-SHA256');signer.update(unsigned);const jwt=unsigned+'.'+signer.sign(account.private_key,'base64url');
const auth=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:jwt})});
if(!auth.ok)throw Error('OAuth failed: '+auth.status);
const token=(await auth.json()).access_token;
const day=n=>new Date(Date.now()-n*86400000).toISOString().slice(0,10);
const range={startDate:day(28),endDate:day(1)};
const scope={filter:{fieldName:'pagePath',stringFilter:{matchType:'BEGINS_WITH',value:'/ai-educational-book/'}}};
async function report(metrics,filter){
const res=await fetch('https://analyticsdata.googleapis.com/v1beta/properties/'+property+':runReport',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({dateRanges:[range],metrics:metrics.map(name=>({name})),dimensionFilter:filter})});
if(!res.ok)throw Error('GA4 report failed: '+res.status);
const row=(await res.json()).rows?.[0]?.metricValues||[];
return Object.fromEntries(metrics.map((m,i)=>[m,Number(row[i]?.value||0)]));
}
const totals=await report(['screenPageViews','activeUsers','sessions'],scope);
const installs=await report(['eventCount','sessions'],{andGroup:{expressions:[scope,{filter:{fieldName:'eventName',stringFilter:{matchType:'EXACT',value:'install_click'}}}]}});
mkdirSync('growth-report',{recursive:true});
const baselineFile='growth-report/baseline.json';
let baseline=existsSync(baselineFile)?JSON.parse(readFileSync(baselineFile,'utf8')):null;
if(!baseline && totals.screenPageViews>0){baseline={range,views:totals.screenPageViews};writeFileSync(baselineFile,JSON.stringify(baseline,null,2))}
const result={range,scope:'AIEB site pagePath',...totals,installClicks:installs.eventCount,installSessionConversion:totals.sessions?installs.sessions/totals.sessions:null,baseline,viewMultiple:baseline?totals.screenPageViews/baseline.views:null};
writeFileSync('growth-report/report.json',JSON.stringify(result,null,2));
console.log(JSON.stringify(result));
