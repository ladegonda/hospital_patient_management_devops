const authScreen = document.querySelector('#auth-screen');
const appShell = document.querySelector('#app-shell');
const loginForm = document.querySelector('#login-form');
const authMessage = document.querySelector('#auth-message');
const notice = document.querySelector('#notice');
const patientForm = document.querySelector('#patient-form');
const appointmentForm = document.querySelector('#appointment-form');
const userForm = document.querySelector('#user-form');
const encounterForm = document.querySelector('#encounter-form');
const triageForm = document.querySelector('#triage-form');
const handoffForm = document.querySelector('#handoff-form');
const medicationForm = document.querySelector('#medication-form');
const patientSearch = document.querySelector('#patient-search');
const todayLabel = document.querySelector('#today-label');

let patients = [];
let appointments = [];
let encounters = [];
let users = [];
let currentUser = null;
let editingPatientCode = null;
let editingAppointmentId = null;
let selectedEncounterId = null;

todayLabel.textContent = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  month: 'long',
  day: 'numeric'
}).format(new Date());

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function showNotice(message, isError) {
  notice.textContent = message;
  notice.classList.toggle('notice-error', Boolean(isError));
  notice.hidden = false;
  window.clearTimeout(showNotice.timeout);
  showNotice.timeout = window.setTimeout(() => {
    notice.hidden = true;
  }, 5000);
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || 'The request could not be completed.');
    error.status = response.status;
    if (response.status === 401 && currentUser) {
      setAuthState(null);
      showAuthError('Your session has expired. Please sign in again.');
    }
    throw error;
  }
  return data;
}

function showAuthError(message) {
  authMessage.textContent = message;
  authMessage.classList.remove('auth-message-success');
  authMessage.hidden = false;
}

function showAuthSuccess(message) {
  authMessage.textContent = message;
  authMessage.classList.add('auth-message-success');
  authMessage.hidden = false;
}

function clearWorkspace() {
  patients = [];
  appointments = [];
  encounters = [];
  users = [];
  selectedEncounterId = null;
  patientSearch.value = '';
  resetPatientForm();
  resetAppointmentForm();
  userForm.reset();
  encounterForm.reset();
  triageForm.reset();
  handoffForm.reset();
  medicationForm.reset();
  document.querySelector('#patients-table').innerHTML = '';
  document.querySelector('#appointments-table').innerHTML = '';
  document.querySelector('#overview-appointments').innerHTML = '';
  document.querySelector('#users-table').innerHTML = '';
  document.querySelector('#encounters-table').innerHTML = '';
  document.querySelector('#medication-orders').innerHTML = '';
  document.querySelector('#encounter-timeline').innerHTML = '';
  document.querySelector('#encounter-detail').hidden = true;
  document.querySelector('#patient-count').textContent = '—';
  document.querySelector('#appointment-count').textContent = '—';
  document.querySelector('#department-count').textContent = '—';
  document.querySelector('#service-status').textContent = '—';
  document.querySelector('#patient-list-count').textContent = '0 records';
  document.querySelector('#appointment-list-count').textContent = '0 visits';
  document.querySelector('#users-count').textContent = '0 users';
  document.querySelector('#encounters-count').textContent = '0 encounters';
  document.querySelector('#notice').hidden = true;
}

function setAuthState(user) {
  currentUser = user;
  authScreen.hidden = Boolean(user);
  appShell.hidden = !user;
  const isAdmin = Boolean(user && user.role === 'admin');
  document.querySelector('#current-user').textContent = user ? user.name : '';
  document.querySelector('#current-user-initial').textContent = user ? user.name.slice(0, 1).toUpperCase() : 'H';
  document.querySelector('#current-role').textContent = user ? ({
    admin: 'Administrator',
    nurse: 'Nurse',
    clinician: 'Clinician'
  }[user.role] || 'Clinician') : '';
  document.querySelector('#users-nav').hidden = !isAdmin;
  document.querySelector('#check-in-panel').hidden = !user || !['admin', 'nurse'].includes(user.role);
  document.querySelector('#triage-panel').hidden = false;
  triageForm.hidden = !user || !['admin', 'nurse'].includes(user.role);
  document.querySelector('#medication-form').hidden = !user || !['admin', 'clinician'].includes(user.role);
  if (user) {
    navigateTo(window.location.hash.slice(1) || (user.role === 'nurse' ? 'care' : 'overview'));
  } else {
    clearWorkspace();
  }
}

function navigateTo(pageName, updateHash) {
  const permittedPages = ['overview', 'patients', 'appointments', 'care', 'users'];
  let page = permittedPages.includes(pageName) ? pageName : 'overview';
  if (page === 'users' && (!currentUser || currentUser.role !== 'admin')) {
    page = 'overview';
  }
  document.querySelectorAll('.page-view').forEach(section => {
    section.hidden = section.id !== `page-${page}`;
  });
  document.querySelectorAll('.nav-item[data-page]').forEach(item => {
    const active = item.dataset.page === page;
    item.classList.toggle('active', active);
    if (active) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
  const titles = {
    overview: 'Overview',
    patients: 'Patients',
    appointments: 'Appointments',
    care: 'Care workflow',
    users: 'User management'
  };
  document.querySelector('#page-title').textContent = titles[page];
  if (updateHash !== false && window.location.hash !== `#${page}`) {
    window.location.hash = page;
  }
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', () => {
  if (currentUser) {
    navigateTo(window.location.hash.slice(1), true);
  }
});

function renderPatients() {
  const query = patientSearch.value.trim().toLowerCase();
  const visiblePatients = patients.filter(patient =>
    `${patient.name} ${patient.patientCode}`.toLowerCase().includes(query)
  );
  document.querySelector('#patients-table').innerHTML = visiblePatients.map(patient => `
    <tr>
      <td><span class="person-avatar">${escapeHtml(patient.name.slice(0, 1).toUpperCase())}</span>${escapeHtml(patient.name)}</td>
      <td><span class="code">${escapeHtml(patient.patientCode)}</span></td>
      <td>${escapeHtml(patient.age)}</td>
      <td>${escapeHtml(patient.sex)}</td>
      <td class="action-cell">
        <button class="table-action" type="button" data-action="edit-patient" data-code="${escapeHtml(patient.patientCode)}">Edit</button>
        <button class="table-action danger" type="button" data-action="delete-patient" data-code="${escapeHtml(patient.patientCode)}">Delete</button>
      </td>
    </tr>
  `).join('');
  document.querySelector('#patients-empty').hidden = visiblePatients.length > 0;
  document.querySelector('#patient-list-count').textContent =
    `${patients.length} ${patients.length === 1 ? 'record' : 'records'}`;

  const patientSelect = document.querySelector('#appointment-patient');
  const selectedPatient = patientSelect.value;
  patientSelect.innerHTML = patients.length
    ? `<option value="">Choose a patient</option>${patients.map(patient =>
      `<option value="${escapeHtml(patient.patientCode)}">${escapeHtml(patient.name)} · ${escapeHtml(patient.patientCode)}</option>`
    ).join('')}`
    : '<option value="">Register a patient first</option>';
  if (patients.some(patient => patient.patientCode === selectedPatient)) {
    patientSelect.value = selectedPatient;
  }
  patientSelect.disabled = patients.length === 0;

  const encounterPatientSelect = document.querySelector('#encounter-patient');
  const selectedEncounterPatient = encounterPatientSelect.value;
  encounterPatientSelect.innerHTML = patients.length
    ? `<option value="">Choose a patient</option>${patients.map(patient =>
      `<option value="${escapeHtml(patient.patientCode)}">${escapeHtml(patient.name)} · ${escapeHtml(patient.patientCode)}</option>`
    ).join('')}`
    : '<option value="">Register a patient first</option>';
  if (patients.some(patient => patient.patientCode === selectedEncounterPatient)) {
    encounterPatientSelect.value = selectedEncounterPatient;
  }
  encounterPatientSelect.disabled = patients.length === 0;
}

function renderAppointments() {
  const patientByCode = new Map(patients.map(patient => [patient.patientCode, patient]));
  document.querySelector('#appointments-table').innerHTML = appointments.map(appointment => {
    const patient = patientByCode.get(appointment.patientCode);
    return `
      <tr>
        <td>${escapeHtml(patient ? patient.name : appointment.patientCode)}</td>
        <td>${escapeHtml(appointment.department)}</td>
        <td>${escapeHtml(appointment.date)}</td>
        <td><span class="appointment-status">${escapeHtml(appointment.status)}</span></td>
        <td class="action-cell">
          <button class="table-action" type="button" data-action="edit-appointment" data-id="${escapeHtml(appointment.id)}">Edit</button>
          <button class="table-action danger" type="button" data-action="delete-appointment" data-id="${escapeHtml(appointment.id)}">Delete</button>
        </td>
      </tr>
    `;
  }).join('');
  document.querySelector('#appointments-empty').hidden = appointments.length > 0;
  document.querySelector('#appointment-list-count').textContent =
    `${appointments.length} ${appointments.length === 1 ? 'visit' : 'visits'}`;

  const upcomingAppointments = appointments
    .filter(appointment => appointment.status === 'Scheduled')
    .slice()
    .sort((left, right) => left.date.localeCompare(right.date))
    .slice(0, 5);
  document.querySelector('#overview-appointments').innerHTML = upcomingAppointments.map(appointment => {
    const patient = patientByCode.get(appointment.patientCode);
    const formattedDate = new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    }).format(new Date(`${appointment.date}T00:00:00`));
    return `
      <tr>
        <td>${escapeHtml(patient ? patient.name : appointment.patientCode)}</td>
        <td>${escapeHtml(appointment.department)}</td>
        <td>${escapeHtml(formattedDate)}</td>
        <td><span class="appointment-status">${escapeHtml(appointment.status)}</span></td>
      </tr>
    `;
  }).join('');
  document.querySelector('#overview-appointments-empty').hidden = upcomingAppointments.length > 0;
}

function renderUsers() {
  document.querySelector('#users-table').innerHTML = users.map(user => `
    <tr>
      <td>${escapeHtml(user.name)}${currentUser.id === user.id ? ' <span class="current-user-label">You</span>' : ''}</td>
      <td>${escapeHtml(user.email)}</td>
      <td><span class="role-badge">${escapeHtml(user.role)}</span></td>
      <td>${escapeHtml(user.createdAt)}</td>
      <td class="action-cell">${currentUser.id === user.id
        ? '<span class="current-user-label">Current account</span>'
        : `<button class="table-action danger" type="button" data-action="delete-user" data-id="${escapeHtml(user.id)}">Delete</button>`}
      </td>
    </tr>
  `).join('');
  document.querySelector('#users-empty').hidden = users.length > 0;
  document.querySelector('#users-count').textContent =
    `${users.length} ${users.length === 1 ? 'user' : 'users'}`;
}

function formatTimestamp(value) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  }).format(new Date(value));
}

function renderCare() {
  const patientByCode = new Map(patients.map(patient => [patient.patientCode, patient]));
  document.querySelector('#encounters-table').innerHTML = encounters.map(encounter => {
    const patient = patientByCode.get(encounter.patientCode);
    return `
      <tr>
        <td>${escapeHtml(patient ? patient.name : encounter.patientCode)}<br><span class="code">${escapeHtml(encounter.patientCode)}</span></td>
        <td>${escapeHtml(formatTimestamp(encounter.createdAt))}</td>
        <td><span class="appointment-status">${escapeHtml(encounter.status)}</span></td>
        <td><button class="table-action" type="button" data-action="open-encounter" data-id="${escapeHtml(encounter.id)}">Open</button></td>
      </tr>
    `;
  }).join('');
  document.querySelector('#encounters-empty').hidden = encounters.length > 0;
  document.querySelector('#encounters-count').textContent =
    `${encounters.length} ${encounters.length === 1 ? 'encounter' : 'encounters'}`;

  const selected = encounters.find(encounter => encounter.id === selectedEncounterId);
  const detail = document.querySelector('#encounter-detail');
  detail.hidden = !selected;
  if (!selected) return;

  const patient = patientByCode.get(selected.patientCode);
  document.querySelector('#encounter-heading').textContent =
    `${patient ? patient.name : selected.patientCode} · ${selected.patientCode}`;
  document.querySelector('#encounter-status').textContent = selected.status;
  const triageSummary = document.querySelector('#triage-summary');
  if (selected.triage) {
    const triage = selected.triage;
    triageSummary.innerHTML = `
      <p><strong>Latest observations</strong></p>
      <p>Temperature ${escapeHtml(triage.temperatureC)} °C · BP ${escapeHtml(triage.bloodPressure)} · Pulse ${escapeHtml(triage.pulseBpm)} bpm · SpO2 ${escapeHtml(triage.oxygenSaturation)}%</p>
      <p>Recorded by ${escapeHtml(triage.recordedBy)} · ${escapeHtml(formatTimestamp(triage.recordedAt))}</p>
    `;
    if (triage.notes) {
      triageSummary.innerHTML += `<p>${escapeHtml(triage.notes)}</p>`;
    }
    triageSummary.hidden = false;
    triageForm.elements.temperatureC.value = triage.temperatureC;
    triageForm.elements.bloodPressure.value = triage.bloodPressure;
    triageForm.elements.pulseBpm.value = triage.pulseBpm;
    triageForm.elements.oxygenSaturation.value = triage.oxygenSaturation;
    triageForm.elements.notes.value = triage.notes;
  } else {
    triageSummary.textContent = 'Triage has not been recorded.';
    triageSummary.hidden = false;
    triageForm.reset();
  }

  document.querySelector('#medication-orders').innerHTML = selected.orders.map(order => `
    <tr>
      <td>${escapeHtml(order.medication)}<br><span class="code">${escapeHtml(order.dose)} · ${escapeHtml(order.route)} · ${escapeHtml(order.frequency)}</span></td>
      <td><span class="appointment-status">${escapeHtml(order.status)}</span></td>
      <td>${order.status === 'Ordered' && currentUser && ['admin', 'nurse'].includes(currentUser.role)
        ? `<button class="table-action" type="button" data-action="administer-order" data-order-id="${escapeHtml(order.id)}">Record administration</button>`
        : order.status === 'Administered'
          ? `<span class="code">${escapeHtml(order.administeredBy)} · ${escapeHtml(formatTimestamp(order.administeredAt))}</span>`
          : '<span class="code">Nurse action</span>'}
      </td>
    </tr>
  `).join('');
  document.querySelector('#medication-orders-empty').hidden = selected.orders.length > 0;

  document.querySelector('#encounter-timeline').innerHTML = selected.timeline.map(event => `
    <li class="timeline-item">
      <span class="timeline-marker" aria-hidden="true"></span>
      <div>
        <p>${escapeHtml(event.message)}</p>
        <span>${escapeHtml(event.author)} · ${escapeHtml(event.role)} · ${escapeHtml(formatTimestamp(event.createdAt))}</span>
      </div>
    </li>
  `).join('');
}

async function refreshUsers() {
  users = await requestJson('/api/users');
  renderUsers();
}

async function refreshDashboard() {
  const [patientData, appointmentData, summary] = await Promise.all([
    requestJson('/api/patients'),
    requestJson('/api/appointments'),
    requestJson('/api/services/summary')
  ]);
  patients = patientData;
  appointments = appointmentData;
  document.querySelector('#patient-count').textContent = summary.registeredPatients;
  document.querySelector('#appointment-count').textContent = summary.scheduledAppointments;
  document.querySelector('#department-count').textContent = summary.departments.length;
  document.querySelector('#service-status').textContent = summary.serviceStatus;

  const departmentSelect = document.querySelector('#appointment-department');
  const selectedDepartment = departmentSelect.value;
  departmentSelect.innerHTML = `<option value="">Choose a department</option>${summary.departments.map(department =>
    `<option>${escapeHtml(department)}</option>`
  ).join('')}`;
  if (summary.departments.includes(selectedDepartment)) {
    departmentSelect.value = selectedDepartment;
  }

  renderPatients();
  renderAppointments();
}

async function refreshCare() {
  encounters = await requestJson('/api/encounters');
  if (!encounters.some(encounter => encounter.id === selectedEncounterId)) {
    selectedEncounterId = encounters.length ? encounters[0].id : null;
  }
  renderCare();
}

async function showDashboard(user) {
  setAuthState(user);
  try {
    await refreshDashboard();
    await refreshCare();
    if (user.role === 'admin') {
      await refreshUsers();
    }
  } catch (error) {
    if (error.status === 401) {
      setAuthState(null);
      showAuthError('Your session has expired. Please sign in again.');
      return;
    }
    showNotice(`Could not load dashboard: ${error.message}`, true);
  }
}

loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = loginForm.querySelector('button[type="submit"]');
  button.disabled = true;
  authMessage.hidden = true;
  try {
    const result = await requestJson('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(loginForm)))
    });
    loginForm.reset();
    await showDashboard(result.user);
  } catch (error) {
    showAuthError(error.message);
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#logout-button').addEventListener('click', async () => {
  try {
    await requestJson('/api/auth/logout', { method: 'POST' });
    setAuthState(null);
    authMessage.hidden = true;
    showAuthSuccess('You have signed out.');
  } catch (error) {
    showNotice(error.message, true);
  }
});

userForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = userForm.querySelector('button[type="submit"]');
  const formData = new FormData(userForm);
  button.disabled = true;
  try {
    await requestJson('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(formData))
    });
    userForm.reset();
    await refreshUsers();
    showNotice('User account created. Share the initial password securely.');
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#users-table').addEventListener('click', async event => {
  const button = event.target.closest('button[data-action="delete-user"]');
  if (!button) return;
  const id = Number(button.dataset.id);
  if (!window.confirm('Delete this user account? Their active sessions will be revoked.')) {
    return;
  }
  button.disabled = true;
  try {
    await requestJson(`/api/users/${id}`, { method: 'DELETE' });
    await refreshUsers();
    showNotice('User account deleted.');
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    button.disabled = false;
  }
});

function resetPatientForm() {
  patientForm.reset();
  editingPatientCode = null;
  document.querySelector('#patient-form-title').textContent = 'Add a patient';
  document.querySelector('#patient-submit-label').textContent = 'Add patient';
  document.querySelector('#patient-cancel-edit').hidden = true;
}

function resetAppointmentForm() {
  appointmentForm.reset();
  editingAppointmentId = null;
  document.querySelector('#appointment-form-title').textContent = 'Schedule appointment';
  document.querySelector('#appointment-submit-label').textContent = 'Schedule visit';
  document.querySelector('#appointment-cancel-edit').hidden = true;
}

function beginPatientEdit(patientCode) {
  const patient = patients.find(record => record.patientCode === patientCode);
  if (!patient) {
    showNotice('Patient not found. Refresh the dashboard and try again.', true);
    return;
  }
  editingPatientCode = patient.patientCode;
  patientForm.elements.name.value = patient.name;
  patientForm.elements.age.value = patient.age;
  patientForm.elements.sex.value = patient.sex;
  document.querySelector('#patient-form-title').textContent = `Edit patient ${patient.patientCode}`;
  document.querySelector('#patient-submit-label').textContent = 'Save patient';
  document.querySelector('#patient-cancel-edit').hidden = false;
  patientForm.elements.name.focus();
}

function beginAppointmentEdit(appointmentId) {
  const appointment = appointments.find(record => record.id === appointmentId);
  if (!appointment) {
    showNotice('Appointment not found. Refresh the dashboard and try again.', true);
    return;
  }
  editingAppointmentId = appointment.id;
  appointmentForm.elements.patientCode.value = appointment.patientCode;
  appointmentForm.elements.department.value = appointment.department;
  appointmentForm.elements.date.value = appointment.date;
  document.querySelector('#appointment-form-title').textContent = `Edit visit #${appointment.id}`;
  document.querySelector('#appointment-submit-label').textContent = 'Save appointment';
  document.querySelector('#appointment-cancel-edit').hidden = false;
  appointmentForm.elements.patientCode.focus();
}

patientSearch.addEventListener('input', renderPatients);

document.querySelector('#patients-table').addEventListener('click', async event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, code } = button.dataset;

  if (action === 'edit-patient') {
    beginPatientEdit(code);
    return;
  }
  if (action !== 'delete-patient' || !window.confirm(
    `Delete patient ${code}? Their appointments and demo care encounters will also be deleted.`
  )) {
    return;
  }

  button.disabled = true;
  try {
    const result = await requestJson(`/api/patients/${encodeURIComponent(code)}`, { method: 'DELETE' });
    if (editingPatientCode === code) resetPatientForm();
    if (editingAppointmentId !== null) {
      const appointmentBeingEdited = appointments.find(item => item.id === editingAppointmentId);
      if (appointmentBeingEdited && appointmentBeingEdited.patientCode === code) {
        resetAppointmentForm();
      }
    }
    await refreshDashboard();
    await refreshCare();
    const appointmentMessage = result.removedAppointments
      ? ` and ${result.removedAppointments} related appointment${result.removedAppointments === 1 ? '' : 's'}`
      : '';
    const encounterMessage = result.removedEncounters
      ? ` and ${result.removedEncounters} related encounter${result.removedEncounters === 1 ? '' : 's'}`
      : '';
    showNotice(`Patient ${code}${appointmentMessage}${encounterMessage} deleted.`);
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#appointments-table').addEventListener('click', async event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const id = Number(button.dataset.id);
  if (button.dataset.action === 'edit-appointment') {
    beginAppointmentEdit(id);
    return;
  }
  if (button.dataset.action !== 'delete-appointment' ||
      !window.confirm(`Delete appointment #${id}?`)) {
    return;
  }

  button.disabled = true;
  try {
    await requestJson(`/api/appointments/${id}`, { method: 'DELETE' });
    if (editingAppointmentId === id) resetAppointmentForm();
    await refreshDashboard();
    showNotice(`Appointment #${id} deleted.`);
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#encounters-table').addEventListener('click', event => {
  const button = event.target.closest('button[data-action="open-encounter"]');
  if (!button) return;
  selectedEncounterId = Number(button.dataset.id);
  renderCare();
  document.querySelector('#encounter-detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

document.querySelector('#medication-orders').addEventListener('click', async event => {
  const button = event.target.closest('button[data-action="administer-order"]');
  if (!button || selectedEncounterId === null) return;
  button.disabled = true;
  try {
    await requestJson(`/api/encounters/${selectedEncounterId}/orders/${Number(button.dataset.orderId)}/administer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    await refreshCare();
    showNotice('Medication administration recorded.');
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#patient-cancel-edit').addEventListener('click', resetPatientForm);
document.querySelector('#appointment-cancel-edit').addEventListener('click', resetAppointmentForm);

patientForm.addEventListener('submit', async event => {
  event.preventDefault();
  const formData = new FormData(patientForm);
  const button = patientForm.querySelector('button');
  const isEditing = editingPatientCode !== null;
  const url = isEditing
    ? `/api/patients/${encodeURIComponent(editingPatientCode)}`
    : '/api/patients';
  button.disabled = true;
  try {
    const patient = await requestJson(url, {
      method: isEditing ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: formData.get('name'),
        age: Number(formData.get('age')),
        sex: formData.get('sex')
      })
    });
    resetPatientForm();
    await refreshDashboard();
    await refreshCare();
    if (!isEditing) {
      document.querySelector('#appointment-patient').value = patient.patientCode;
    }
    showNotice(isEditing ? `Patient ${patient.patientCode} updated.` : `Patient ${patient.patientCode} added.`);
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    button.disabled = false;
  }
});

appointmentForm.addEventListener('submit', async event => {
  event.preventDefault();
  const formData = new FormData(appointmentForm);
  const button = appointmentForm.querySelector('button');
  const isEditing = editingAppointmentId !== null;
  const url = isEditing
    ? `/api/appointments/${editingAppointmentId}`
    : '/api/appointments';
  button.disabled = true;
  try {
    const appointment = await requestJson(url, {
      method: isEditing ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patientCode: formData.get('patientCode'),
        department: formData.get('department'),
        date: formData.get('date')
      })
    });
    resetAppointmentForm();
    await refreshDashboard();
    showNotice(isEditing ? `Appointment #${appointment.id} updated.` : 'Appointment scheduled.');
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    button.disabled = false;
  }
});

encounterForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = encounterForm.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const formData = new FormData(encounterForm);
    const encounter = await requestJson('/api/encounters', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(formData))
    });
    encounterForm.reset();
    selectedEncounterId = encounter.id;
    await refreshCare();
    showNotice('Patient checked in. The encounter timeline is ready for the team.');
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    button.disabled = false;
  }
});

triageForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (selectedEncounterId === null) return;
  const button = triageForm.querySelector('button[type="submit"]');
  const formData = new FormData(triageForm);
  button.disabled = true;
  try {
    await requestJson(`/api/encounters/${selectedEncounterId}/triage`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        temperatureC: Number(formData.get('temperatureC')),
        bloodPressure: formData.get('bloodPressure'),
        pulseBpm: Number(formData.get('pulseBpm')),
        oxygenSaturation: Number(formData.get('oxygenSaturation')),
        notes: formData.get('notes')
      })
    });
    await refreshCare();
    showNotice('Nurse triage saved to the shared timeline.');
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    button.disabled = false;
  }
});

handoffForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (selectedEncounterId === null) return;
  const button = handoffForm.querySelector('button[type="submit"]');
  const formData = new FormData(handoffForm);
  button.disabled = true;
  try {
    await requestJson(`/api/encounters/${selectedEncounterId}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: formData.get('message') })
    });
    handoffForm.reset();
    await refreshCare();
    showNotice('Update shared with the care team.');
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    button.disabled = false;
  }
});

medicationForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (selectedEncounterId === null) return;
  const button = medicationForm.querySelector('button[type="submit"]');
  const formData = new FormData(medicationForm);
  button.disabled = true;
  try {
    await requestJson(`/api/encounters/${selectedEncounterId}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(formData))
    });
    medicationForm.reset();
    await refreshCare();
    showNotice('Clinician medication order recorded for nurse review.');
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    button.disabled = false;
  }
});

requestJson('/api/auth/me').then(result => showDashboard(result.user)).catch(error => {
  setAuthState(null);
  if (error.status !== 401) {
    showAuthError(`Could not connect to the service: ${error.message}`);
  }
});
