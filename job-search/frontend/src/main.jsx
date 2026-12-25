import React, {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Briefcase, ChartNoAxesColumn, Compass, FileText, LayoutDashboard, LogOut, Mail, MessageSquare, Search, Settings, Sparkles, Upload, X} from 'lucide-react';
import './style.css';

const routes = [
  ['dashboard','Dashboard',LayoutDashboard], ['jobs','Find Jobs',Search], ['resume','Resume Analyzer',FileText],
  ['match','Job Matches',Activity], ['cover','Cover Letter Generator',Mail], ['tracking','Application Tracker',Briefcase],
  ['interview','Interview Preparation',MessageSquare], ['career','Career Advisor',Compass], ['settings','Settings',Settings],
];
const stages = ['Saved','Applied','Interview','Offer','Closed'];
const emptyApplication = {title:'',company:'',status:'Saved',url:'',notes:'',applied_on:''};
const guidance = {
  resume:['Resume Analyzer','Upload a PDF or DOCX to identify strengths and get specific revision suggestions.','Analyze resume'],
  match:['Job Matches','Compare your resume against a role and get a percentage with an explanation.','Calculate match'],
  cover:['Cover Letter Generator','Turn your experience and a job description into a tailored draft.','Generate cover letter'],
  interview:['Interview Preparation','Practice technical and HR questions for your target role.','Build practice plan'],
  career:['Career Advisor','Explore career directions and build a practical skills roadmap.','Get recommendations'],
};

async function request(path, method='GET', body) {
  const upload = body instanceof FormData;
  const response = await fetch('/api/' + path, {
    method, headers: body && !upload ? {'Content-Type':'application/json'} : {},
    body: upload ? body : body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 204) return;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = Array.isArray(data?.detail) ? data.detail.map(item => item.msg).join(' ') : data?.detail;
    throw Object.assign(new Error(message || 'The server could not complete the request.'), {status:response.status});
  }
  return data;
}

function Button({children, secondary=false, ...props}) {
  return <button className={secondary ? 'button secondary' : 'button'} {...props}>{children}</button>;
}
function Notice({error}) { return error ? <div className="notice" role="alert">{error}</div> : null; }
function Heading({title, subtitle}) {
  return <header className="page-heading"><h1>{title}</h1><p>{subtitle}</p></header>;
}
function Card({children, className=''}) { return <section className={'card ' + className}>{children}</section>; }

function Auth({onLogin}) {
  const [register,setRegister] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      await request(register ? 'register' : 'login','POST',Object.fromEntries(new FormData(event.currentTarget)));
      await onLogin();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <main className="auth">
    <div className="auth-brand"><Brand/><div><div className="eyebrow">YOUR CAREER WORKSPACE</div><h1>Find your<br/>next role.</h1><p>Search real listings, tailor your application materials, and keep track of every opportunity.</p></div><span>Job search · Application prep · Career planning</span></div>
    <div className="auth-panel"><form className="auth-form" onSubmit={submit}>
      <Heading title={register?'Create your account':'Welcome back'} subtitle={register?'Set up your Rolepath workspace.':'Sign in to your Rolepath workspace.'}/>
      <Notice error={error}/>
      {register && <label>Name<input name="name" autoComplete="name" required maxLength={100}/></label>}
      <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254}/></label>
      <label>Password<input name="password" type="password" autoComplete={register?'new-password':'current-password'} required minLength={8} maxLength={128}/></label>
      <Button disabled={busy}>{busy?'Please wait…':register?'Create account':'Sign in'}<ArrowRight size={18}/></Button>
      <button type="button" className="text-link" onClick={()=>{setRegister(!register);setError('');}}>{register?'Already have an account? Sign in':'New to Rolepath? Create an account'}</button>
    </form></div>
  </main>;
}

function Brand() {
  return <div className="brand"><span className="brand-icon"><ArrowDownRight size={20}/><ArrowUpRight size={20}/></span>Rolepath</div>;
}

function Dashboard({profile, applications, history, navigate}) {
  const scores = history.filter(item=>item.task==='match');
  const average = scores.length ? Math.round(scores.reduce((sum,item)=>sum+item.score,0)/scores.length)+'%' : '—';
  const figures = [
    ['Tracked applications',applications.length,Briefcase,'mint'],['Interviews',applications.filter(item=>item.status==='Interview').length,MessageSquare,'blue'],
    ['Average match',average,Activity,'violet'],['Resume',profile.filename?'Uploaded':'Pending',FileText,'orange'],
  ];
  return <>
    <div className="hero"><div><div className="eyebrow"><Sparkles size={15}/> CAREER WORKSPACE</div><h1>Welcome, {profile.name.split(' ')[0]}.</h1><p>Find roles, prepare your materials, and manage your applications in one place.</p><Button onClick={()=>navigate('jobs')}>Explore jobs <ArrowRight size={17}/></Button></div><div className="hero-art" aria-hidden="true"><div className="ring"/><div className="ring"/><div className="ring"/><ArrowUpRight size={140} strokeWidth={1}/></div></div>
    <div className="stats">{figures.map(([label,value,Icon,tone])=><Card key={label}><span className={'tile-icon '+tone}><Icon size={19}/></span><strong>{value}</strong><span>{label}</span></Card>)}</div>
    <div className="dashboard-grid">
      <Card><div className="section-title"><div><h2>Application pipeline</h2><p>Current applications by stage</p></div><ChartNoAxesColumn size={20}/></div>
        <div className="chart">{stages.map(stage=>{const count=applications.filter(item=>item.status===stage).length;return <div className="chart-row" key={stage}><span>{stage}</span><div><div style={{width:(count/(applications.length||1)*100)+'%'}}/></div><strong>{count}</strong></div>;})}</div>
        <button className="text-link" onClick={()=>navigate('tracking')}>Open tracker <ArrowRight size={15}/></button>
      </Card>
      <Card><div className="section-title"><div><h2>Prepare your next application</h2><p>Tools for each step of your search</p></div></div>
        {[['resume','Analyze your resume',FileText],['match','Check your fit for a role',Activity],['interview','Practice for an interview',MessageSquare]].map(([id,label,Icon])=><button className="shortcut" key={id} onClick={()=>navigate(id)}><span className="tile-icon mint"><Icon size={17}/></span>{label}<ArrowRight size={16}/></button>)}
      </Card>
    </div>
  </>;
}

function AgentResult({value}) {
  if (!value) return null;
  return <Card className="result"><div className="section-title"><h2><Sparkles size={18}/> AI result</h2>{typeof value.score === 'number' && <strong className="score">{value.score}% match</strong>}</div><div className="result-text">{value.text || value.explanation}</div></Card>;
}

function useAgent(onResult) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [result,setResult] = useState(null);
  async function run(task, payload={}) {
    setBusy(true);setError('');setResult(null);
    try {
      const data = await request('agents/'+task,'POST',payload);
      setResult(data);await onResult();
    } catch (err) {setError(err.message);} finally {setBusy(false);}
  }
  return {busy,error,result,run};
}

function AgentPage({task,profile,setProfile,selectedJob,history,reload}) {
  const [description,setDescription] = useState(selectedJob ? (selectedJob.title+' at '+selectedJob.company+'\n'+selectedJob.description).slice(0,20000) : '');
  const [uploadError,setUploadError] = useState('');
  const [uploading,setUploading] = useState(false);
  const [title,subtitle,action] = guidance[task];
  const agent = useAgent(reload);
  const previous = history.find(item=>item.task===task);
  async function upload(event) {
    const file = event.target.files[0];
    if (!file) return;
    const body = new FormData();body.append('file',file);
    event.target.value='';
    setUploading(true);setUploadError('');
    try {setProfile(await request('resume','POST',body));} catch(err){setUploadError(err.message);} finally {setUploading(false);}
  }
  async function clearResume() {
    setUploading(true);setUploadError('');
    try {setProfile(await request('resume','DELETE'));} catch(err){setUploadError(err.message);} finally {setUploading(false);}
  }
  return <><Heading title={title} subtitle={subtitle}/>
    <Card className="editor">
      {(task==='resume'||task==='match'||task==='cover') && <>
        <Notice error={uploadError}/>
        <label className="upload"><Upload size={24}/><span>{uploading?'Updating resume…':profile.filename||'Choose a resume'}</span><small>Text-based PDF or DOCX · up to 5 MB</small><input type="file" accept=".pdf,.docx" onChange={upload} disabled={uploading||agent.busy}/></label>
        {profile.filename&&<button className="text-link" disabled={uploading||agent.busy} onClick={clearResume}>Remove resume</button>}
      </>}
      <form onSubmit={event=>{event.preventDefault();const fields=Object.fromEntries(new FormData(event.currentTarget));agent.run(task,fields);}}>
        <Notice error={agent.error}/>
        {['match','cover','interview'].includes(task)&&<label>Job description<textarea name="description" value={description} onChange={event=>setDescription(event.target.value)} required={task!=='interview'} maxLength={20000} rows={7}/></label>}
        <label>{task==='career'?'Career goal':'Additional context'}{task==='career'?'':' (optional)'}<textarea name="goal" maxLength={2000} rows={3} required={task==='career'} placeholder={task==='career'?'Describe your target role or the skills you want to develop…':'Add a focus area or details to consider…'}/></label>
        <small>AI requests send relevant account information and the text you enter to Groq.</small>
        <Button disabled={agent.busy || uploading}><Sparkles size={17}/>{agent.busy?'Working…':action}</Button>
      </form>
    </Card>
    <AgentResult value={agent.result || (!agent.busy && !agent.error && previous)}/>
  </>;
}

function Jobs({matchJob,saveJob,reload}) {
  const [filters,setFilters] = useState({q:'',location:'',category:'',remote:false});
  const [appliedFilters,setAppliedFilters] = useState(filters);
  const [data,setData] = useState({jobs:[],total:0,categories:[]});
  const [offset,setOffset] = useState(0);
  const [busy,setBusy] = useState(true);
  const [error,setError] = useState('');
  const [saveError,setSaveError] = useState('');
  const [saving,setSaving] = useState(null);
  const [saved,setSaved] = useState([]);
  const [expanded,setExpanded] = useState(null);
  const agent = useAgent(reload);
  async function search(nextOffset=0, query=filters) {
    setBusy(true);setError('');
    try {
      setData(await request('jobs?'+new URLSearchParams({...query,offset:nextOffset})));
      setAppliedFilters(query);setOffset(nextOffset);
    } catch(err){setError(err.message);} finally{setBusy(false);}
  }
  useEffect(()=>{search();},[]);
  async function save(job) {
    setSaving(job.id);setSaveError('');
    try {await saveJob(job);setSaved(current=>[...current,job.id]);}
    catch(err){setSaveError(err.message);} finally{setSaving(null);}
  }
  return <><Heading title="Find Jobs" subtitle="Search recent listings from Arbeitnow, with a focus on Europe."/>
    <Card><form className="filters" onSubmit={event=>{event.preventDefault();search();}}>
      <label>Keywords<input maxLength={120} placeholder="Role, company, or skill" value={filters.q} onChange={event=>setFilters({...filters,q:event.target.value})}/></label>
      <label>Location<input maxLength={100} placeholder="Candidate region" value={filters.location} onChange={event=>setFilters({...filters,location:event.target.value})}/></label>
      <label>Category<select value={filters.category} onChange={event=>setFilters({...filters,category:event.target.value})}><option value="">All categories</option>{data.categories.map(category=><option key={category}>{category}</option>)}</select></label>
      <Button disabled={busy}><Search size={17}/>Search</Button>
    </form><label className="checkbox"><input type="checkbox" checked={filters.remote} onChange={event=>setFilters({...filters,remote:event.target.checked})}/>Remote only</label></Card>
    <div className="toolbar"><span aria-live="polite">{busy?'Loading listings…':error?'':data.total+' listings'+(data.stale?' · cached results':'')}</span><Button secondary disabled={agent.busy} onClick={()=>agent.run('search',{goal:'Suggest search keywords for: '+Object.values(filters).filter(Boolean).join(', ')})}><Sparkles size={16}/>{agent.busy?'Working…':'Suggest keywords'}</Button></div>
    <Notice error={error||agent.error||saveError}/><AgentResult value={agent.result}/>
    {!busy&&!error&&<><div className="job-grid">{data.jobs.map(job=><Card key={job.id}>
      <div className="section-title"><span className="tile-icon mint"><Briefcase size={19}/></span>{(job.remote||job.category)&&<span className="tag">{job.remote?'Remote':job.category}</span>}</div>
      <h2>{job.title}</h2><p>{job.company} · {job.location}</p>
      <button className="text-link" onClick={()=>setExpanded(expanded===job.id?null:job.id)}>{expanded===job.id?'Hide description':'View description'}</button>
      {expanded===job.id&&<p className="job-description">{job.description}</p>}
      <div className="actions"><Button secondary onClick={()=>matchJob(job)}>Check match</Button><Button secondary disabled={saving!==null||saved.includes(job.id)} onClick={()=>save(job)}>{saved.includes(job.id)?'Saved':saving===job.id?'Saving…':'Save'}</Button></div>
      <a className="text-link" href={job.url} target="_blank" rel="noreferrer">View on Arbeitnow <ArrowUpRight size={16}/></a>
    </Card>)}</div>{!data.total&&<Card>No listings match these filters.</Card>}
    {data.total>12&&<div className="toolbar"><Button secondary disabled={!offset} onClick={()=>search(Math.max(0,offset-12),appliedFilters)}>Previous</Button><span>Page {Math.floor(offset/12)+1} of {Math.ceil(data.total/12)}</span><Button secondary disabled={offset+12>=data.total} onClick={()=>search(offset+12,appliedFilters)}>Next</Button></div>}</>}
  </>;
}

function Tracker({items,reload}) {
  const [edit,setEdit] = useState(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const agent = useAgent(reload);
  async function mutate(method, item) {
    setBusy(true);setError('');
    try {
      const body = method==='DELETE' ? undefined : {...item,url:item.url||null,applied_on:item.applied_on||null};
      await request('applications'+(item.id?'/'+item.id:''),method,body);
      await reload();setEdit(null);
    } catch(err){setError(err.message);} finally{setBusy(false);}
  }
  return <><Heading title="Application Tracker" subtitle="Record opportunities and monitor their progress."/>
    <div className="toolbar"><Button onClick={()=>setEdit({...emptyApplication})}>Add application</Button><Button secondary disabled={!items.length||agent.busy} onClick={()=>agent.run('tracking')}><Sparkles size={16}/>{agent.busy?'Working…':'Plan follow-ups'}</Button></div>
    <Notice error={error||agent.error}/><AgentResult value={agent.result}/>
    {edit&&<Card className="editor"><div className="section-title"><h2>{edit.id?'Edit application':'New application'}</h2><button className="icon-button" aria-label="Close editor" onClick={()=>setEdit(null)}><X size={18}/></button></div>
      <form onSubmit={event=>{event.preventDefault();mutate(edit.id?'PUT':'POST',{...edit,...Object.fromEntries(new FormData(event.currentTarget))});}} key={edit.id||'new'}>
      <div className="form-grid">
        <label>Role<input name="title" required maxLength={200} defaultValue={edit.title}/></label>
        <label>Company<input name="company" required maxLength={200} defaultValue={edit.company}/></label>
        <label>Stage<select name="status" defaultValue={edit.status}>{stages.map(stage=><option key={stage}>{stage}</option>)}</select></label>
        <label>Date applied<input name="applied_on" type="date" defaultValue={edit.applied_on||''}/></label>
      </div><label>Listing URL<input name="url" type="url" defaultValue={edit.url||''}/></label><label>Notes<textarea name="notes" maxLength={4000} defaultValue={edit.notes}/></label>
      <Button disabled={busy}>{busy?'Saving…':'Save application'}</Button>
    </form></Card>}
    <Card className="table-card">{items.length?<table><thead><tr><th>Role</th><th>Company</th><th>Stage</th><th>Applied</th><th>Actions</th></tr></thead><tbody>
      {items.map(item=><tr key={item.id}><td>{item.url?<a href={item.url} target="_blank" rel="noreferrer">{item.title} ↗</a>:item.title}</td><td>{item.company}</td><td><span className="tag">{item.status}</span></td><td>{item.applied_on||'—'}</td><td><div className="actions"><button className="text-link" onClick={()=>setEdit(item)}>Edit</button><button className="text-link danger" disabled={busy} onClick={()=>{if(window.confirm('Remove this application?'))mutate('DELETE',item);}}>Remove</button></div></td></tr>)}
    </tbody></table>:<p>No tracked applications yet. Add one here or save a listing from Find Jobs.</p>}</Card>
  </>;
}

function ProfileSettings({profile,setProfile}) {
  const [error,setError] = useState('');
  const [status,setStatus] = useState('');
  const [busy,setBusy] = useState(false);
  const [health,setHealth] = useState(null);
  useEffect(()=>{request('health').then(setHealth).catch(err=>setError(err.message));},[]);
  async function save(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);setError('');setStatus('');
    try {setProfile(await request('profile','PUT',body));setStatus('Profile saved.');}
    catch(err){setError(err.message);} finally{setBusy(false);}
  }
  return <><Heading title="Settings" subtitle="Manage your profile and check the AI connection configuration."/>
    <Card className="editor"><form onSubmit={save}><Notice error={error}/><label>Display name<input name="name" required maxLength={100} defaultValue={profile.name}/></label><label>Email<input value={profile.email} readOnly/></label><Button disabled={busy}>Save profile</Button>{status&&<span role="status">{status}</span>}</form></Card>
    {health&&<Card><h2>Groq</h2><p>{health.model} · {health.groq_configured?'Server key configured':'Server key missing'}</p></Card>}
  </>;
}

function currentRoute() {const route=window.location.hash.slice(1);return routes.some(([id])=>id===route)?route:'dashboard';}
function App() {
  const [profile,setProfile] = useState(null);
  const [booting,setBooting] = useState(true);
  const [error,setError] = useState('');
  const [page,setPage] = useState(currentRoute);
  const [selectedJob,setSelectedJob] = useState(null);
  const [items,setItems] = useState([]);
  const [history,setHistory] = useState([]);
  async function reload() {
    const [applications,results]=await Promise.all([request('applications'),request('results')]);
    setItems(applications);setHistory(results);
  }
  async function load() { const account=await request('profile');await reload();setProfile(account); }
  useEffect(()=>{
    load().catch(err=>{if(err.status!==401)setError(err.message);}).finally(()=>setBooting(false));
    function updateRoute(){setPage(currentRoute());}
    window.addEventListener('hashchange',updateRoute);
    return ()=>window.removeEventListener('hashchange',updateRoute);
  },[]);
  function navigate(next,job=null){setSelectedJob(job);window.location.hash=next;setPage(next);}
  async function signOut(){try{await request('logout','POST');setProfile(null);setItems([]);setHistory([]);setError('');navigate('dashboard');}catch(err){setError(err.message);}}
  async function saveJob(job){await request('applications','POST',{title:job.title,company:job.company,url:job.url});await reload();}
  if (booting) return <div className="boot" role="status">Opening Rolepath…</div>;
  if (!profile) return <><Notice error={error}/><Auth onLogin={async()=>{await load();setError('');}}/></>;
  return <div className="shell">
    <aside><Brand/><nav aria-label="Workspace">{routes.map(([id,label,Icon])=><a key={id} href={'#'+id} aria-current={page===id?'page':undefined} onClick={event=>{event.preventDefault();navigate(id);}}><Icon size={19}/><span>{label}</span></a>)}</nav><button onClick={signOut} className="sign-out"><LogOut size={18}/>Sign out</button></aside>
    <div className="workspace"><div className="topbar"><span>{routes.find(([id])=>page===id)[1]}</span><div><span className="avatar">{profile.name.slice(0,2).toUpperCase()}</span><span>{profile.name}</span></div></div>
    <main className="workspace-main"><Notice error={error}/>
      {page==='dashboard'&&<Dashboard profile={profile} applications={items} history={history} navigate={navigate}/>}
      {page==='jobs'&&<Jobs matchJob={job=>navigate('match',job)} saveJob={saveJob} reload={reload}/>}
      {guidance[page]&&<AgentPage key={page+':'+(selectedJob?.id||'')} task={page} profile={profile} setProfile={setProfile} selectedJob={selectedJob} reload={reload} history={history}/>}
      {page==='tracking'&&<Tracker items={items} reload={reload}/>}
      {page==='settings'&&<ProfileSettings profile={profile} setProfile={setProfile}/>}
    </main></div>
  </div>;
}

createRoot(document.getElementById('root')).render(<App/>);
