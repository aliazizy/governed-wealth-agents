const routeLabels = {documents:'Self-service with documents', meeting:'Adviser-led meeting', manual:'Manual self-service'};
const relationships = ['Spouse','Adult child','Sibling','Trustee','Child','Parent','Other'];
const groupLabels = {families:'Family profile and current situation', members:'Family members', goals:'Family goals', tasks:'Follow-up tasks'};

export function createIntakeUI({api, esc, label, notify, actions, signIn, signOut}) {
  const formData = form => Object.fromEntries(new FormData(form));
  const button = (action, text) => '<button type="button" data-action="' + action + '">' + esc(text) + '</button>';
  const opt = (value, selected, title = value) => '<option value="' + esc(value) + '"' + (value === selected ? ' selected' : '') + '>' + esc(title) + '</option>';
  let inviteToken = new URLSearchParams(location.hash.slice(1)).get('intake');
  if (inviteToken) history.replaceState(null, '', location.pathname + location.search);

  function redeem(root) {
    if (!inviteToken) return false;
    root.innerHTML = '<main class="login-panel"><h1>Set up your family intake</h1><form id="redeem-intake"><label>Choose a password<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="200" required></label><button class="primary">Accept invitation</button></form></main>';
    root.querySelector('form').onsubmit = event => {
      event.preventDefault();
      const form = event.currentTarget;
      actions(async () => {
        const result = await api('/intake/redeem', {method:'POST',body:{...formData(form),token:inviteToken}});
        inviteToken = null;
        await signIn(result);
      });
    };
    return true;
  }

  async function open(root, admin) {
    root.innerHTML = '<p>Loading family intake…</p>';
    const cases = await api('/intake');
    if (!root.isConnected) return;
    if (!admin) {
      root.innerHTML = '<main class="content"><button id="intake-sign-out">Sign out</button><div id="intake-detail"></div></main>';
      root.querySelector('#intake-sign-out').onclick = () => actions(signOut);
      if (cases[0]) show(root.querySelector('#intake-detail'), cases[0], false);
      return;
    }
    root.innerHTML = '<h1>Family intake</h1><form class="form-grid" id="new-intake"><label>Account holder<input name="name" maxlength="100" required></label><label>Email<input name="email" type="email" required></label><label>Intake route<select name="route">' +
      Object.entries(routeLabels).map(([key,value]) => opt(key, '', value)).join('') +
      '</select></label><button class="primary">Generate invitation</button></form><div id="intake-invitation"></div><h2>Intake cases</h2><div id="intake-list">' +
      cases.slice().reverse().map(item => '<button type="button" data-case="' + esc(item.id) + '">' + esc(item.name + ' · ' + item.status) + '</button>').join(' ') +
      '</div><div id="intake-detail"></div>';
    root.querySelector('form').onsubmit = event => {
      event.preventDefault();
      const fields = formData(event.currentTarget);
      actions(async () => {
        const invite = await api('/intake',{method:'POST',body:fields});
        await open(root, true);
        invitation(root.querySelector('#intake-invitation'), invite, fields.email);
      });
    };
    root.querySelectorAll('[data-case]').forEach(control => {
      control.onclick = () => actions(async () => show(root.querySelector('#intake-detail'), await api('/intake/' + control.dataset.case), true));
    });
  }

  function invitation(root, result, email) {
    const url = location.origin + '/#intake=' + result.token;
    const mail = 'mailto:' + encodeURIComponent(email) + '?subject=' + encodeURIComponent('Kelvin Family Office invitation') + '&body=' + encodeURIComponent('Open this private link to set up your family intake. The invitation expires in 48 hours.\n\n' + url);
    root.innerHTML = '<label>Private invitation link<input readonly value="' + esc(url) + '"></label><p>Expires ' + esc(new Date(result.expiresAt).toLocaleString()) + '</p><a href="' + esc(mail) + '">Open email draft</a>';
    root.querySelector('input').onclick = event => event.target.select();
  }

  function fields(item, group, row, index) {
    return Object.entries(item.fields[group]).map(([key,type]) => {
      if (group === 'members' && key === 'relationship') return '';
      const value = row[key] ?? '';
      const attr = ' data-group="' + group + '" data-row="' + index + '" data-field="' + key + '"';
      let control;
      if (group === 'tasks' && key === 'owner') {
        control = '<select' + attr + '>' + opt('', '', 'Choose workspace assignee') + (item.assignees || []).map(user => opt(user.id,value,user.name + ' (' + user.email + ')')).join('') + '</select>';
        if (value && !(item.assignees || []).some(user => user.id === value)) control += '<small>Suggested assignee: ' + esc(value) + '</small>';
      } else if (Array.isArray(type)) control = '<select' + attr + '>' + opt('',value,'Choose') + type.map(choice => opt(choice,value)).join('') + '</select>';
      else if (type === 'textarea') control = '<textarea rows="3" maxlength="12000"' + attr + '>' + esc(value) + '</textarea>';
      else control = '<input type="' + ({money:'number',date:'date'}[type] || 'text') + '"' + (type === 'money' ? ' min="0.01" step="0.01"' : '') + attr + ' value="' + esc(value) + '">';
      return '<label>' + esc(group === 'families' && key === 'notes' ? 'Current situation and notes' : label(key)) + control + '</label>';
    }).join('');
  }

  function draftForm(item, admin, readonly) {
    const draft = item.draft;
    const groups = ['families','members','goals',...(admin ? ['tasks'] : [])];
    return '<form id="intake-draft"><fieldset' + (readonly ? ' disabled' : '') + '>' + groups.map(group => {
      const rows = group === 'families' ? [draft.families] : draft[group];
      const repeat = ['goals','tasks'].includes(group);
      return '<h3>' + groupLabels[group] + '</h3>' + rows.map((row,index) => '<div class="card feature"><h4>' +
        esc(group === 'members' ? index === 0 ? 'Account holder' : 'Member ' + index + ' · ' + item.relationships[index-1] : groupLabels[group]) +
        '</h4><div class="form-grid">' + fields(item,group,row,index) + '</div>' +
        (repeat && !readonly ? '<button type="button" data-remove-row="' + group + '" data-index="' + index + '">Remove</button>' : '') +
        '</div>').join('') + (repeat && !readonly ? '<button type="button" data-add-row="' + group + '">Add ' + (group === 'goals' ? 'goal' : 'task') + '</button>' : '');
    }).join('') + '</fieldset>' + (!readonly ? '<button class="primary">Save draft</button>' : '') + '</form>';
  }

  function readDraft(root, item) {
    const draft = structuredClone(item.draft);
    root.querySelectorAll('[data-field]').forEach(input => {
      const {group,row,field} = input.dataset;
      const values = group === 'families' ? draft.families : draft[group][Number(row)];
      if (group === 'tasks' && field === 'owner' && !input.value && values.owner && !item.assignees.some(account => account.id === values.owner)) return;
      values[field] = input.type === 'number' && input.value ? Number(input.value) : input.value;
    });
    return draft;
  }

  function show(root, item, admin) {
    const editable = ['Draft','Needs corrections'].includes(item.status);
    const reviewing = admin && item.status === 'Submitted';
    const canDraft = item.basicSaved && (item.route !== 'meeting' || admin);
    const documents = item.route === 'documents' && item.basicSaved;
    const meeting = item.route === 'meeting' && reviewing;
    const canExtract = documents && editable && item.documents.length || meeting && item.transcript;
    root.innerHTML = '<section class="card feature"><h2>' + esc(item.name) + '</h2><p>' + esc(routeLabels[item.route] + ' · ' + item.status) + '</p>' +
      (item.reviewNote ? '<p>' + esc(item.reviewNote) + '</p>' : '') +
      (admin && ['Invited','Revoked'].includes(item.status) ? button('reissue','Generate replacement link') + (item.status === 'Invited' ? button('revoke','Revoke link') : '') : '') +
      '<div id="case-invitation"></div>' +
      (editable ? '<form class="form-grid" id="intake-basic"><label>Additional family members<input id="intake-count" type="number" min="0" max="19" value="' + item.relationships.length + '"></label><div id="intake-relations"></div><button>Save basic details</button></form>' :
        item.basicSaved ? '<p>Account holder and ' + item.relationships.length + ' additional members. ' + esc(item.relationships.join(', ')) + '</p>' : '') +
      (documents ? '<h3>Supporting documents</h3><ul>' + item.documents.map(doc => '<li><a href="/api/intake/' + item.id + '/' + doc.id + '">' + esc(doc.name) + '</a> · ' + esc(doc.member ? 'Member ' + doc.member : 'Account holder') + (editable ? ' <button type="button" data-remove-file="' + doc.id + '">Remove</button>' : '') + '</li>').join('') + '</ul>' +
        (editable ? '<form class="form-grid" id="intake-file"><label>Related person<select name="member">' + opt(0,0,'Account holder') + item.relationships.map((rel,i) => opt(i+1,0,'Member ' + (i+1) + ' · ' + rel)).join('') + '</select></label><label>PDF, PNG or JPEG, up to 2 MB<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg" required></label><button>Upload document</button></form>' : '') : '') +
      (meeting ? '<form id="intake-transcript"><h3>Meeting transcript</h3><label>Governance meeting<select name="meetingId" required>' + opt('', '', 'Choose an existing meeting') + item.meetings.map(row => opt(row.id,item.meetingId,row.name + (row.due ? ' · ' + row.due : ''))).join('') +
        '</select></label><label>Transcript<textarea name="transcript" rows="8" maxlength="100000" required>' + esc(item.transcript) + '</textarea></label><button>Save transcript</button></form>' : '') +
      (canExtract ? '<form id="intake-extract"><label><input type="checkbox" required> I have permission to send this source material to Google Gemini for extraction.</label><button>Extract draft details</button></form>' : '') +
      (item.evidence?.length ? '<h3>Extraction evidence</h3><ul>' + item.evidence.map(line => '<li>' + esc(line) + '</li>').join('') + '</ul>' : '') +
      (item.suggestion ? '<details><summary>Review extracted suggestion</summary><pre style="white-space:pre-wrap">' + esc(JSON.stringify(item.suggestion,null,2)) + '</pre></details>' + button('apply','Use extracted details in draft') : '') +
      (canDraft ? draftForm(item,admin,!editable && !reviewing) : '') +
      (editable && item.basicSaved ? button('submit','Submit for admin review') : '') +
      (reviewing ? '<form id="intake-return"><label>Corrections requested<textarea name="note" required maxlength="2000"></textarea></label><button>Return for corrections</button></form>' + button('approve','Approve and create family records') : '') +
      (item.status === 'Approved' ? '<p>Approved family profile and related records have been saved.</p>' : '') +
      '</section>';

    const request = async (action, body = {}) => {
      const next = await api('/intake/' + item.id + '/' + action,{method:'POST',body:{revision:item.revision,...body}});
      if (!root.isConnected) return;
      show(root,next,admin);
      if (next.token) invitation(root.querySelector('#case-invitation'),next,item.email);
      notify('Intake updated');
    };
    function onSubmit(id, handler) {
      const form = root.querySelector(id);
      if (form) form.onsubmit = event => {
        event.preventDefault();
        const submit = event.submitter;
        if (submit) submit.disabled = true;
        actions(async () => {try { await handler(form); } finally {if (submit) submit.disabled = false;}});
      };
    }
    const count = root.querySelector('#intake-count');
    if (count) {
      const renderRelationships = () => {
        const target = root.querySelector('#intake-relations');
        const existing = [...target.querySelectorAll('select')].map(field => field.value);
        target.innerHTML = Array.from({length:Math.max(0, Math.min(19, Math.trunc(Number(count.value) || 0)))},(_,i) => '<label>Member ' + (i+1) + ' relationship<select name="relationship" required>' + opt('', '', 'Choose') + relationships.map(rel => opt(rel,existing[i] || item.relationships[i])).join('') + '</select></label>').join('');
      };
      count.oninput = renderRelationships;
      renderRelationships();
    }
    onSubmit('#intake-basic', form => request('basic',{relationships:new FormData(form).getAll('relationship')}));
    onSubmit('#intake-file', async form => {
      const {file,member} = formData(form);
      if (!file?.size || file.size > 2*1024*1024) throw new Error('Choose a file up to 2 MB');
      const content = await new Promise((resolve,reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await request('document',{name:file.name,member:Number(member),content});
    });
    onSubmit('#intake-transcript', form => request('transcript',formData(form)));
    onSubmit('#intake-draft', () => request('draft',{draft:readDraft(root,item)}));
    onSubmit('#intake-extract', () => request('extract',{consent:true}));
    onSubmit('#intake-return', form => request('return',formData(form)));
    root.querySelectorAll('[data-remove-file]').forEach(control => control.onclick = () => actions(() => request('remove-document',{documentId:control.dataset.removeFile})));
    root.querySelectorAll('[data-add-row],[data-remove-row]').forEach(control => control.onclick = () => {
      const draft = readDraft(root,item);
      const group = control.dataset.addRow || control.dataset.removeRow;
      if (control.dataset.addRow && draft[group].length < 30) draft[group].push(group === 'tasks' ? {status:'Open'} : {});
      else if (control.dataset.removeRow) draft[group].splice(Number(control.dataset.index),1);
      show(root,{...item,draft},admin);
    });
    root.querySelectorAll('[data-action]').forEach(control => control.onclick = () => actions(async () => {
      control.disabled = true;
      try {
        const action = control.dataset.action;
        if (['submit','approve'].includes(action) && root.querySelector('#intake-draft:not(:has(fieldset[disabled]))')) {
          const saved = await api('/intake/' + item.id + '/draft',{method:'POST',body:{revision:item.revision,draft:readDraft(root,item)}});
          item.revision = saved.revision;
        }
        await request(action);
      } finally {control.disabled = false;}
    }));
  }

  return {open, redeem};
}
