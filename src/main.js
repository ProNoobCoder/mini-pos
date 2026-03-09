import { auth, db } from './firebase.js'
import {
  signInWithEmailAndPassword,
  signOut,
  createUserWithEmailAndPassword,
  updatePassword,
  onAuthStateChanged,
} from 'firebase/auth'
import {
  doc, getDoc, setDoc, collection, getDocs,
  updateDoc, deleteDoc, serverTimestamp,
} from 'firebase/firestore'

/* ──────────────────────────────────────────
   Helpers
────────────────────────────────────────── */
const usernameToEmail = u => `${u.toLowerCase().trim()}@minigrocerypos.app`

const $ = id => document.getElementById(id)

function showError(el, msg) {
  el.textContent = msg
  el.classList.remove('hidden')
}
function clearError(el) {
  el.textContent = ''
  el.classList.add('hidden')
}

function setLoading(btn, textId, loaderId, on) {
  $(textId).classList.toggle('hidden', on)
  $(loaderId).classList.toggle('hidden', !on)
  btn.disabled = on
}

/* ──────────────────────────────────────────
   Seed default accounts (first boot)
────────────────────────────────────────── */
async function seedDefaultAccounts() {
  const defaults = [
    { username: 'admin',  password: 'admin123',  role: 'admin',
      perms: { pos: true, inventory: true, reports: true } },
    { username: 'user',   password: 'user123',   role: 'cashier',
      perms: { pos: true, inventory: false, reports: false } },
  ]

  for (const u of defaults) {
    const email = usernameToEmail(u.username)
    const ref   = doc(db, 'users', u.username)
    const snap  = await getDoc(ref)
    if (!snap.exists()) {
      try {
        const cred = await createUserWithEmailAndPassword(auth, email, u.password)
        await setDoc(ref, {
          uid: cred.user.uid, username: u.username, role: u.role,
          perms: u.perms, active: true, createdAt: serverTimestamp(),
        })
        // Sign back out after seeding (won't disturb UI – called before onAuthStateChanged sets up)
      } catch (e) {
        // Already exists in Auth – just ensure Firestore doc exists
        if (e.code === 'auth/email-already-in-use') {
          await setDoc(ref, {
            username: u.username, role: u.role, perms: u.perms,
            active: true, createdAt: serverTimestamp(),
          }, { merge: true })
        }
      }
    }
  }
}

/* ──────────────────────────────────────────
   Login Form
────────────────────────────────────────── */
const loginForm  = $('login-form')
const loginErr   = $('login-error')
const loginBtn   = $('login-btn')
const togglePass = $('toggle-pass')
const passInput  = $('password')

togglePass.addEventListener('click', () => {
  const isText = passInput.type === 'text'
  passInput.type = isText ? 'password' : 'text'
  togglePass.textContent = isText ? '👁' : '🙈'
})

loginForm.addEventListener('submit', async e => {
  e.preventDefault()
  clearError(loginErr)
  const username = $('username').value.trim()
  const password = passInput.value

  if (!username || !password) {
    return showError(loginErr, 'Please enter both username and password.')
  }

  setLoading(loginBtn, 'btn-text', 'btn-loader', true)
  try {
    const email = usernameToEmail(username)
    await signInWithEmailAndPassword(auth, email, password)
    // onAuthStateChanged handles the rest
  } catch (err) {
    const msg =
      err.code === 'auth/invalid-credential' ||
      err.code === 'auth/user-not-found'     ||
      err.code === 'auth/wrong-password'
        ? 'Invalid username or password.'
        : 'Login failed. Please try again.'
    showError(loginErr, msg)
    setLoading(loginBtn, 'btn-text', 'btn-loader', false)
  }
})

/* ──────────────────────────────────────────
   Auth State
────────────────────────────────────────── */
let currentUser = null  // { uid, username, role, perms }

onAuthStateChanged(auth, async fireUser => {
  if (!fireUser) {
    showLogin()
    return
  }
  // Fetch Firestore profile
  const snaps = await getDocs(collection(db, 'users'))
  let profile = null
  snaps.forEach(d => { if (d.data().uid === fireUser.uid) profile = { id: d.id, ...d.data() } })

  if (!profile) {
    // uid not in Firestore – sign out
    await signOut(auth); return
  }

  currentUser = profile
  showApp()
})

/* ──────────────────────────────────────────
   Show / Hide Login / App
────────────────────────────────────────── */
function showLogin() {
  $('login-overlay').classList.remove('hidden')
  $('app').classList.add('hidden')
  setLoading(loginBtn, 'btn-text', 'btn-loader', false)
}

function showApp() {
  $('login-overlay').classList.add('hidden')
  $('app').classList.remove('hidden')

  // Update sidebar user chip
  $('display-name').textContent  = currentUser.username
  $('display-role').textContent  = currentUser.role === 'admin' ? 'Administrator' : 'Cashier'
  $('user-avatar').textContent   = currentUser.username[0].toUpperCase()

  // Show admin-only nav items
  document.querySelectorAll('.admin-only').forEach(el => {
    el.classList.toggle('hidden', currentUser.role !== 'admin')
  })

  // Apply cashier page permissions
  if (currentUser.role !== 'admin') {
    if (!currentUser.perms?.inventory) $('nav-inventory').style.display = 'none'
    if (!currentUser.perms?.reports)   $('nav-reports').style.display   = 'none'
  }

  // Set date
  $('pos-date').textContent = new Date().toLocaleDateString('en-US', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  })

  // Navigate to POS by default
  navigateTo('pos')
  if (currentUser.role === 'admin') loadUsers()
}

/* ──────────────────────────────────────────
   Navigation
────────────────────────────────────────── */
function navigateTo(page) {
  document.querySelectorAll('.page').forEach(s => {
    s.classList.toggle('active', false)
    s.classList.add('hidden')
  })
  const target = $(`page-${page}`)
  if (target) { target.classList.remove('hidden'); target.classList.add('active') }

  document.querySelectorAll('.nav-item').forEach(a => {
    a.classList.toggle('active', a.dataset.page === page)
  })
}

document.querySelectorAll('.nav-item').forEach(a => {
  a.addEventListener('click', e => {
    e.preventDefault()
    const page = a.dataset.page
    if (!page) return

    // Permission check for cashiers
    if (currentUser?.role !== 'admin') {
      if (page === 'inventory' && !currentUser?.perms?.inventory) return
      if (page === 'reports'   && !currentUser?.perms?.reports)   return
    }
    navigateTo(page)
    if (page === 'users') loadUsers()
  })
})

/* ──────────────────────────────────────────
   Logout
────────────────────────────────────────── */
$('logout-btn').addEventListener('click', async () => {
  await signOut(auth)
  currentUser = null
})

/* ──────────────────────────────────────────
   Load Users Table
────────────────────────────────────────── */
async function loadUsers() {
  const tbody = $('users-tbody')
  tbody.innerHTML = '<tr><td colspan="5" class="table-loading">Loading…</td></tr>'
  const snap = await getDocs(collection(db, 'users'))
  const rows = []

  snap.forEach(d => {
    const u = { id: d.id, ...d.data() }
    rows.push(u)
  })

  rows.sort((a, b) => (a.role === 'admin' ? -1 : 1))

  tbody.innerHTML = rows.map(u => {
    const isAdmin   = u.role === 'admin'
    const perms     = u.perms || {}
    const permTags  = ['pos', 'inventory', 'reports'].map(p =>
      `<span class="perm-tag ${perms[p] ? 'on' : ''}">${p}</span>`
    ).join('')
    const actions   = isAdmin
      ? `<span style="color:var(--muted);font-size:.8rem">Protected</span>`
      : `<div class="action-btns">
          <button class="btn-edit" data-id="${u.id}">✏️ Edit</button>
          <button class="btn-del"  data-id="${u.id}" data-name="${u.username}">🗑 Remove</button>
         </div>`
    return `<tr>
      <td><strong>${u.username}</strong></td>
      <td><span class="role-badge role-${u.role}">${u.role}</span></td>
      <td>${permTags}</td>
      <td><span class="status-dot ${u.active ? 'status-active' : 'status-inactive'}">${u.active ? 'Active' : 'Inactive'}</span></td>
      <td>${actions}</td>
    </tr>`
  }).join('')

  // Edit buttons
  tbody.querySelectorAll('.btn-edit').forEach(btn => {
    btn.addEventListener('click', () => openEditModal(btn.dataset.id, rows))
  })
  // Delete buttons
  tbody.querySelectorAll('.btn-del').forEach(btn => {
    btn.addEventListener('click', () => openConfirmModal(btn.dataset.id, btn.dataset.name))
  })
}

/* ──────────────────────────────────────────
   Add / Edit User Modal
────────────────────────────────────────── */
const userModal    = $('user-modal')
const userForm     = $('user-form')
const modalErr     = $('modal-error')
const passHint     = $('pass-hint')
const passFieldGrp = $('password-field-group')

$('btn-add-user').addEventListener('click', () => openAddModal())
$('modal-close').addEventListener('click', closeModal)
$('btn-cancel').addEventListener('click', closeModal)

function openAddModal() {
  $('modal-title').textContent = 'Add Cashier'
  $('edit-uid').value = ''
  $('new-username').value = ''
  $('new-password').value = ''
  $('perm-inventory').checked = false
  $('perm-reports').checked   = false
  passHint.classList.add('hidden')
  $('new-username').disabled = false
  $('new-password').placeholder = 'Min 6 characters'
  clearError(modalErr)
  userModal.classList.remove('hidden')
}

function openEditModal(id, rows) {
  const u = rows.find(r => r.id === id)
  if (!u) return
  $('modal-title').textContent    = 'Edit Cashier'
  $('edit-uid').value             = id
  $('new-username').value         = u.username
  $('new-username').disabled      = true
  $('new-password').value         = ''
  $('new-password').placeholder   = 'Leave blank to keep current'
  $('perm-inventory').checked     = !!u.perms?.inventory
  $('perm-reports').checked       = !!u.perms?.reports
  passHint.classList.remove('hidden')
  clearError(modalErr)
  userModal.classList.remove('hidden')
}

function closeModal() {
  userModal.classList.add('hidden')
}

userModal.addEventListener('click', e => { if (e.target === userModal) closeModal() })

userForm.addEventListener('submit', async e => {
  e.preventDefault()
  clearError(modalErr)

  const editId   = $('edit-uid').value
  const username = $('new-username').value.trim()
  const password = $('new-password').value
  const perms    = {
    pos:       true,
    inventory: $('perm-inventory').checked,
    reports:   $('perm-reports').checked,
  }

  if (!username) return showError(modalErr, 'Username is required.')
  if (!editId && password.length < 6) return showError(modalErr, 'Password must be at least 6 characters.')

  const saveBtn = $('btn-save')
  setLoading(saveBtn, 'save-text', 'save-loader', true)

  try {
    if (editId) {
      // Edit existing – update perms in Firestore only
      await updateDoc(doc(db, 'users', editId), { perms })
      // Password change via admin would require Admin SDK; inform user
      if (password) showError(modalErr, 'Password change requires Admin SDK. Only permissions updated.')
    } else {
      // Create new cashier
      const email    = usernameToEmail(username)
      const existing = await getDoc(doc(db, 'users', username))
      if (existing.exists()) return showError(modalErr, 'Username already exists.'), setLoading(saveBtn, 'save-text', 'save-loader', false)

      const cred = await createUserWithEmailAndPassword(auth, email, password)
      // Re-sign in as admin (creating a new user signs us into that account)
      // To avoid losing admin session, use a secondary app instance
      // For simplicity here, we record the new uid and re-authenticate as admin
      await setDoc(doc(db, 'users', username), {
        uid: cred.user.uid, username, role: 'cashier',
        perms, active: true, createdAt: serverTimestamp(),
      })
      // Re-sign in as current admin
      const adminEmail = usernameToEmail(currentUser.username)
      // We'll prompt: store admin creds temporarily in session
      const adminPass = sessionStorage.getItem('__acp')
      if (adminPass) {
        await signInWithEmailAndPassword(auth, adminEmail, adminPass)
      }
    }

    closeModal()
    await loadUsers()
  } catch (err) {
    const msg = err.code === 'auth/email-already-in-use'
      ? 'Username already taken.'
      : err.message || 'Failed to save user.'
    showError(modalErr, msg)
  }

  setLoading(saveBtn, 'save-text', 'save-loader', false)
})

/* ──────────────────────────────────────────
   Confirm Delete Modal
────────────────────────────────────────── */
const confirmModal = $('confirm-modal')
let deleteTarget = null

$('confirm-close').addEventListener('click',  () => confirmModal.classList.add('hidden'))
$('confirm-cancel').addEventListener('click', () => confirmModal.classList.add('hidden'))
confirmModal.addEventListener('click', e => { if (e.target === confirmModal) confirmModal.classList.add('hidden') })

function openConfirmModal(id, name) {
  deleteTarget = id
  $('confirm-username').textContent = name
  confirmModal.classList.remove('hidden')
}

$('confirm-delete').addEventListener('click', async () => {
  if (!deleteTarget) return
  await deleteDoc(doc(db, 'users', deleteTarget))
  // Note: removing from Firebase Auth requires Admin SDK on backend
  confirmModal.classList.add('hidden')
  deleteTarget = null
  await loadUsers()
})

/* ──────────────────────────────────────────
   Store admin pass in session for re-auth
   after creating cashier accounts
────────────────────────────────────────── */
loginForm.addEventListener('submit', e => {
  const pass = $('password').value
  sessionStorage.setItem('__acp', pass)
}, { capture: true })

/* ──────────────────────────────────────────
   Boot – seed default accounts then init auth
────────────────────────────────────────── */
;(async () => {
  try { await seedDefaultAccounts() } catch (_) {}
  // onAuthStateChanged already registered above
})()
