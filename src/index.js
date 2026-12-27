import { removeCheckpoint } from './androidJournal.js';
import { validBackupDates, recoveryHistory, readRecovery, removeRecovery, preserveRecovery, parseBackup, mergeImported, BACKUP_BYTES } from './backupStore.js';
import { stable, notebookSummary } from './syncModel.js';
import { pickWebBackup } from './backupFiles.js';
import { NATIVE_OAUTH_KEY, nativeOAuthStorage, createNativeOAuthGate } from './nativeOAuth.js';
import { emailNoticeCopy } from './emailNotice.js';
import { createAuthPresentation } from './authPresentation.js';
import { createWebPush } from './webPush.js';
import { reminderMoment } from './reminderModel.js';
import { usesNativeDatePicker, showDatePicker } from './datePicker.js';
import { refreshDeviceTimeFormat, showClockPicker } from './timePicker.js';
import { renewAccountSession, renewAccountFromLink, reauthenticationMethods } from './reauthentication.js';
import { t, getLanguage, setLanguage, createLanguagePreferences } from './i18n.js';
import { openNotebook, closeNotebook, saveNotebook, onSaveStatus, flushNotebook, hasPendingChanges, isLocallySaved, readCloudChanges, getDraft, getSyncDetails, getRecoveryCopy, inspectConflict, resolveConflict } from './notebookStore.js';
import { supabase, SUPABASE_URL, SUPABASE_PUBLIC_KEY } from './supabaseClient.js';
import { LocalNotifications } from '@capacitor/local-notifications';
import { createReminderEngine } from './reminderEngine.js';
import { listEntries, createMobileNotebook } from './mobileNotebook.js';
import { isNativeApp, setupNativeApp, openAuthBrowser, resetDeletedAccountData, saveNativeBackup, pickNativeBackup } from './nativeApp.js';
import { readCachedAccount } from './localAccount.js';
import { AUTH_REDIRECT_URL, createAuthLinkHandler, parseAuthLink, isPasswordResetReturnLink } from './authDeepLink.js';
import { syncFailurePhase } from './syncFailure.js';
import { boundedFetch } from './networkFetch.js';
import { authErrorMessage, emailSendErrorMessage, createGoogleLogin } from './googleAuth.js';
import { createClient } from '@supabase/supabase-js';
import { createEmailConfirmation, EMAIL_CONFIRMATION_URL } from './emailConfirmation.js';
import { requestAccountDeletion, clearDeletedAccount, isAccountDeleted } from './accountDeletion.js';
import { PASSWORD_RESET_URL, readRecoveryTokens, createPasswordRecovery } from './passwordRecovery.js';
import { createAccountGuard } from './accountGuard.js';
let mobileUI = null;
let reminderEngine = null;
let webPush = null;
let pendingPushOpen = null;
const retiredAccounts = new Set();
// all major functions are stored in these objects
import {toDosManager, domManipulator, notesManager} from "./todoFunctions.js"

// main window to render to
const display = document.querySelector('.main');
// button that opens form to create a new todo
const openForm = document.querySelector('.new-todo');
// button that closes form
const closeForm = document.querySelector('.create-new__close');
// background overlay behind create new todo form
const overlayNew = document.querySelector('.overlay-new');
// the create new todo form 
const addToDoForm = document.querySelector('.create-new');
// popup div that displays details of a todo
const detailsPopup = document.querySelector('.details-popup');
// background overlay behind details popup
const detailsOverlay = document.querySelector('.overlay-details');
// popup div that allows editing of todo item
const editPopup = document.querySelector('.edit-popup');
// background overlay behind edit popup. i should have used a single overlay but it messed with the positionings
// of all the diferent popups. next time ill make it work with one overlay. probably just need to set display none
// to the irrelevent popops
const editOverlay = document.querySelector('.overlay-edit');
// for some reason i have two variables for the same element. ill leave it for now
const editForm = document.querySelector('.edit-popup');
// each nav item that displays a different sub array of to-dos
const toDoFolders = document.querySelectorAll('.todo-folder');
// button to submit new project creation
const createProject = document.querySelector('.create-new__project-submit');
// button to submit new note creation
const createNote = document.querySelector('.create-new__note-submit');
// nav links to switch between creating a new todo, form and note from within the creation form
const newToDoLink = document.querySelector('#new-todo-link'); 
const newProjectLink = document.querySelector('#new-project-link'); 
const newNoteLink = document.querySelector('#new-note-link'); 
// menus to display when the corresponding creation nav links are clicked
const newToDoMenu = document.querySelector('#new-todo-menu');
const newProjectMenu = document.querySelector('#new-project-menu');
const newNoteMenu = document.querySelector('#new-note-menu');


// Each authenticated account starts with its own empty state.
const todos = Object.assign(Object.create(null), { home: [], today: [], week: [] });
const notes = [];

// initial homescreen render
domManipulator.renderAllToDos(todos, display);
domManipulator.renderProjectNames(todos, display);

// scroll to top of project names on page load
const projectsDiv = document.querySelector('.projects');
projectsDiv.scrollTop = 0;


// naviagtion side bar
// changes current folder to selected nav item
toDoFolders.forEach(folder => {
    folder.addEventListener("click", e => domManipulator.changeFolder(e, todos, display));
})

// control which form menu is open 
newToDoLink.addEventListener('click', () =>{
    // turn off other menus
    newProjectMenu.style.display = "none";
    newNoteMenu.style.display = "none";
    // DISPLAY SELECTED MENU
    newToDoMenu.style.display = "flex";
})

newProjectLink.addEventListener('click', () =>{
    // turn off other menus
    newToDoMenu.style.display = "none";
    newNoteMenu.style.display = "none";
    // DISPLAY SELECTED MENU
    newProjectMenu.style.display = "flex";
})

newNoteLink.addEventListener('click', () =>{
    // turn off other menus
    newToDoMenu.style.display = "none";
    newProjectMenu.style.display = "none";
    // DISPLAY SELECTED MENU
    newNoteMenu.style.display = "flex";
})

// toggles display on for overlay and form when the open form button is clicked
openForm.addEventListener('click', () => {
    overlayNew.classList.toggle('overlay-new-invisible');
    addToDoForm.classList.toggle('create-new-open');
})

// closes the form and toggles the display back 
closeForm.addEventListener('click', () => {
    overlayNew.classList.toggle('overlay-new-invisible');
    addToDoForm.classList.toggle('create-new-open');

    // I want the form to fade out before the inputs are reset.
    // i ended up using this sleep a lot, so next time i will put it into its own function for easier reuse. 
    const sleep = (milliseconds) => {
        return new Promise(resolve => setTimeout(resolve, milliseconds))
      }
    
    sleep(300).then(() => {
        // clear inputs after form closes 
        addToDoForm.reset();
        // removes active status from all priority buttons
        domManipulator.removeActivePriority();

        // resets form popup to shot new todo menu
        document.querySelector('#new-project-menu').style.display = "none";
        document.querySelector('#new-note-menu').style.display = "none";
        document.querySelector('#new-todo-menu').style.display = "flex";

        // resets form navigation to show active new todo link
        domManipulator.resetActiveFormLink();
    })
})

// when the submit new todo button is pressed, grab data from the form and create a new todo
addToDoForm.addEventListener('submit', e => {
    toDosManager.addNewToDo(e, todos, display, overlayNew, addToDoForm);
});

// add new poject
createProject.addEventListener('click', e => {
    toDosManager.addNewProject(e, todos, overlayNew, addToDoForm, display);
    
    const sleep = (milliseconds) => {
        return new Promise(resolve => setTimeout(resolve, milliseconds))
      }
    sleep(300).then(() => {
        // resets form active link back to new todo
        domManipulator.resetActiveFormLink();
    })
})

// add new note
createNote.addEventListener('click', e => {
    notesManager.addNewNote(e, notes, overlayNew, addToDoForm, display);

    const sleep = (milliseconds) => {
        return new Promise(resolve => setTimeout(resolve, milliseconds))
      }
    sleep(300).then(() => {
        // resets form active link back to new todo
        domManipulator.resetActiveFormLink();
    })
    
})

// button that confirms edit on a todo
editForm.addEventListener('submit', e => {
    toDosManager.editToDo(e, todos, display, editOverlay, editForm);
})

// when a low / medium / high priority button is clicked in the create new todo form,
// then apply styling to that button to signify it has been clicked. also erases styling
// from previously clicked priority button.
const priorityBtns = document.querySelectorAll('.create-new__priority-btn');
    priorityBtns.forEach(btn => {
    btn.addEventListener('click', e =>{
        domManipulator.activePriority(e);
    });
})

// close details popup
const closeDetails = document.querySelector('.details-popup__close');
closeDetails.addEventListener('click', () => {
    detailsPopup.classList.toggle("details-popup-open");
    detailsOverlay.classList.toggle("overlay-details-invisible");
})

// close edit popup
const closeEdit = document.querySelector('.edit-popup__close');
closeEdit.addEventListener('click', () => {
    editPopup.classList.toggle("edit-popup-open");
    editOverlay.classList.toggle("overlay-edit-invisible");
})

// navigate to notes menu
// renders the notes and applys selected styling to the notes nav link
document.querySelector('#notes-nav').addEventListener('click', () => notesManager.arrangeNotes(notes));
document.querySelector('#notes-nav').addEventListener('click', (e) => domManipulator.updateActiveNavMain(e));

// selecting the outer li element so i can change folders by clicking this element as well as the inner li text.
let todoLinks = document.querySelectorAll('.nav__item--link');
todoLinks = Array.from(todoLinks);
// pop off the notes link since it already works without this hack
todoLinks.pop();
// naviagtion 2, for when the surrounding li item is clicked.
// i tried for a long time to make this work in a cleaner way but couldnt make it work.
//
todoLinks.forEach(folder => {
    folder.addEventListener("click", e => domManipulator.changeFolder2(e, todos, display));
})

// hamburger menu for mobile
const mobileMenu = document.querySelector('.menu-btn');
// flag that keeps track of if the menu is open or closed
let mobileMenuOpen = false;
// i couldnt add classes to the before and after divs, so did it inline instead,
// i really should have made it work with toggling classes like i usually do.
// this makes the hamburger icon spin into a cross upon clicking, then spins back when clicked again.
mobileMenu.addEventListener('click', () => {
    mobileMenuOpen = !mobileMenuOpen;
    if (mobileMenuOpen) {
        document.querySelector('.side-bar').style.left = 0;
        document.querySelector('.menu-btn__icon--before').style.transform = "rotate(135deg)";
        document.querySelector('.menu-btn__icon--before').style.top = "2px";
        document.querySelector('.menu-btn__icon--after').style.transform = "rotate(-135deg)";
        document.querySelector('.menu-btn__icon--after').style.top = "-2px";
        document.querySelector('.menu-btn__icon').style.backgroundColor = "transparent";
        
    } else {
        document.querySelector('.side-bar').style.left = "140px";
        document.querySelector('.menu-btn__icon--before').style.transform = "rotate(0)";
        document.querySelector('.menu-btn__icon--before').style.top = "-6px";
        document.querySelector('.menu-btn__icon--after').style.transform = "rotate(0)";
        document.querySelector('.menu-btn__icon--after').style.top = "6px";
        document.querySelector('.menu-btn__icon').style.backgroundColor = "#f7f7f7";
    }
})

// this sets an event listener on each of the todo / project / notes link within the create new form.
// it then sets active link styling to the selected link and removes it from the previous active link.
const createNewOptions = document.querySelectorAll('.create-new__options-items');
createNewOptions.forEach(option => {
    option.addEventListener('click', e => {
        createNewOptions.forEach(option => {
            option.classList.remove('create-new__options-items-active');
        });
        e.target.classList.add('create-new__options-items-active');
    });
})


const authScreen = document.querySelector('#auth-screen');
const todoApp = document.querySelector('#todo-app');
const authForm = document.querySelector('#auth-form');
const authSwitch = document.querySelector('#auth-switch');
const authTitle = document.querySelector('#auth-title');
const authSubmit = document.querySelector('#auth-submit');
const authMessage = document.querySelector('#auth-message');
const authConfirm = document.querySelector('#auth-confirm');
const authConfirmEmail = document.querySelector('#auth-confirm-email');
const authConfirmBack = document.querySelector('#auth-confirm-back');
const authPassword = document.querySelector('#auth-password');
const authGoogle = document.querySelector('#auth-google');
const authGoogleArea = document.querySelector('#auth-google-area');
const passwordToggle = document.querySelector('#auth-password-toggle');
const authForgot = document.querySelector('#auth-forgot');
const recoveryForm = document.querySelector('#auth-recovery-form');
const recoveryEmail = document.querySelector('#auth-recovery-email');
const recoverySend = document.querySelector('#auth-recovery-send');
const recoveryBack = document.querySelector('#auth-recovery-back');
let recoveryRequestBusy = false;
const logout = document.querySelector('#logout-btn');
let registering = false;
let activeUser = null;
let activeUserEmail = '';
let activeAuthMethods = (() => { try { return reauthenticationMethods(JSON.parse(localStorage.getItem('sb-ihvwqqvndmwtislvgamd-auth-token') || 'null')?.user); } catch (_) { return reauthenticationMethods(null); } })();
let googleReauthPending = null;
let googleReauthRunning = false;
let nativePasswordRecovery = null;
let nativeOAuthReturning = null, nativeOAuthCompleted = null;
let authOperationGeneration = 0;

// A separate non-persistent client prevents a cancelled verification request
// from silently changing the active account when its network response arrives.
const confirmationAuth = createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'todo-personal:confirmation-check' },
    global: { fetch: boundedFetch }
});

const nativeOAuthGate = isNativeApp() ? createNativeOAuthGate(localStorage) : null;
const nativeOAuthClient = isNativeApp() ? createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY, {
    auth: { persistSession: true, storage: nativeOAuthStorage(localStorage), storageKey: NATIVE_OAUTH_KEY,
        autoRefreshToken: false, detectSessionInUrl: false, flowType: 'pkce' }, global: { fetch: boundedFetch }
}) : null;
let confirmationStatus = null;
let emailNoticeKind = 'confirmation';
const confirmationMessages = {
    waiting: 'Ожидаем подтверждение почты. Откройте письмо на любом устройстве. После подтверждения вход здесь завершится автоматически в течение 30 секунд.',
    offline: 'Нет соединения. Продолжим проверку подтверждения, когда появится интернет.',
    expired: 'Ожидание завершено. Если почта подтверждена, вернитесь к входу и введите пароль.',
    limited: 'Слишком много попыток. Подождите немного, затем вернитесь к входу.',
    failed: 'Не удалось завершить вход. Вернитесь к входу и проверьте почту и пароль.'
};
const emailConfirmation = createEmailConfirmation({
    auth: confirmationAuth.auth,
    applySession: session => supabase.auth.setSession(session),
    visible: () => !document.hidden && !authConfirm.hidden,
    onStatus(status) {
        confirmationStatus = status;
        if (emailNoticeKind !== 'recovery' && confirmationMessages[status]) document.querySelector('#auth-confirm-instructions').textContent = t(confirmationMessages[status]);
    }
});
window.addEventListener('focus', () => emailConfirmation.check());
document.addEventListener('visibilitychange', () => { if (!document.hidden) emailConfirmation.check(); });

function renderEmailNotice() {
    const copy = emailNoticeCopy(emailNoticeKind);
    const existing = emailNoticeKind === 'existing';
    document.querySelector('#auth-confirm-title').textContent = t(copy.title || 'Проверьте почту');
    authConfirmBack.textContent = t(existing ? 'Войти' : 'Вернуться к входу');
    authConfirmBack.classList.toggle('td-primary', existing);
    authConfirmBack.classList.toggle('td-link', !existing);
    document.querySelector('#auth-existing-recovery').hidden = !existing;
    document.querySelector('#auth-existing-recovery').textContent = t('Восстановить пароль');
    document.querySelector('#auth-confirm-lead').textContent = t(copy.lead);
    document.querySelector('#auth-confirm-instructions').textContent = t(
        emailNoticeKind !== 'recovery' && confirmationMessages[confirmationStatus]
            ? confirmationMessages[confirmationStatus] : copy.instructions);
}
function showEmailNotice(kind, email) {
    emailConfirmation.stop();
    emailNoticeKind = kind;
    confirmationStatus = null;
    recoveryForm.hidden = true;
    authForm.hidden = authSwitch.hidden = authForgot.hidden = authTitle.hidden = true;
    authConfirmEmail.textContent = email;
    authConfirm.hidden = false;
    authPassword.value = '';
    authMessage.textContent = '';
    renderEmailNotice();
    updateGoogleVisibility();
    document.querySelector('#auth-confirm-title').focus();
}
function renderAuthCopy() {
    const recovering = !recoveryForm.hidden;
    authTitle.textContent = t(recovering ? 'Забыли пароль?' : registering ? 'Начнём с чистого листа' : 'С возвращением');
    document.querySelector('.auth-card__intro').textContent = t(recovering
        ? 'Отправим ссылку для восстановления на почту.' : registering
        ? 'Создай аккаунт — сохрани свои идеи.' : 'Твои мысли и планы — на своём месте.');
}
function renderAuthLanguage() {
    document.documentElement.lang = getLanguage();
    document.querySelectorAll('[data-auth-text]').forEach(el => { el.textContent = t(el.dataset.authText); });
    renderAuthCopy();
    authSubmit.textContent = t(registering ? 'Создать аккаунт' : 'Войти');
    authSwitch.textContent = t(registering ? 'Уже есть аккаунт? Войти' : 'Создать аккаунт');
    document.querySelectorAll('.auth-retry').forEach(el => { if (el.dataset.authText) el.textContent = t(el.dataset.authText); });
    passwordToggle.textContent = t(authPassword.type === 'password' ? 'Показать пароль' : 'Скрыть пароль');
    renderEmailNotice();
}
const languagePreferences = createLanguagePreferences({
    storage: localStorage, languages: navigator.languages || [navigator.language], systemWhenSignedOut: true,
    updateUser: options => supabase.auth.updateUser(options),
    onChange(language) {
        setLanguage(language);
        renderAuthLanguage();
        mobileUI?.render();
        reminderEngine?.refresh();
        webPush?.refresh();
    },
    onStatus(status) {
        if (status === 'error') showAccountMessage(t('Не удалось сохранить язык на устройстве. Освободите место и попробуйте снова.'));
    }
});
setLanguage(languagePreferences.getLanguage());
renderAuthLanguage();
function changeLanguage(language) {
    const before = getLanguage();
    const saved = languagePreferences.choose(language);
    if (saved && before !== language) {
        // Clear only the obsolete auth status, preserving email/password and registration mode.
        if (!activeUser) authMessage.textContent = '';
        else showAccountMessage(t('Выбор сохранён на устройстве. Отправим в аккаунт при подключении.'));
    }
    if (saved) setTimeout(() => languagePreferences.sync(), 0);
    return saved;
}
window.addEventListener('online', () => languagePreferences.sync());
window.addEventListener('focus', () => languagePreferences.sync());

function updateGoogleVisibility() { authGoogleArea.hidden = Boolean(activeUser) || authConfirm.hidden === false || authForm.hidden; }
function closeRecoveryForm() {
    recoveryForm.hidden = true;
    renderAuthCopy();
    recoveryForm.reset();
    authForm.hidden = Boolean(activeUser);
    authSwitch.hidden = Boolean(activeUser);
    authForgot.hidden = Boolean(activeUser) || registering;
    updateGoogleVisibility();
}
authForgot.addEventListener('click', () => {
    if (activeUser || authSubmit.disabled) return;
    emailConfirmation.stop();
    recoveryEmail.value = document.querySelector('#auth-email').value.trim();
    authPassword.value = '';
    authForm.hidden = authSwitch.hidden = authForgot.hidden = true;
    recoveryForm.hidden = false;
    renderAuthCopy();
    authMessage.textContent = '';
    updateGoogleVisibility();
    recoveryEmail.focus();
});
recoveryBack.addEventListener('click', () => {
    if (recoveryRequestBusy) return;
    closeRecoveryForm();
    authMessage.textContent = '';
});
recoveryForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (recoveryRequestBusy || recoveryForm.hidden) return;
    recoveryRequestBusy = true;
    recoverySend.disabled = recoveryBack.disabled = recoveryEmail.disabled = true;
    authMessage.textContent = t('Отправляем письмо…');
    try {
        const { error } = await confirmationAuth.auth.resetPasswordForEmail(recoveryEmail.value.trim(), { redirectTo: PASSWORD_RESET_URL });
        // An OAuth return can finish while this request is pending.
        if (activeUser || recoveryForm.hidden) return;
        if (error) authMessage.textContent = t(emailSendErrorMessage(error));
        else {
            document.querySelector('#auth-email').value = recoveryEmail.value.trim();
            showEmailNotice('recovery', recoveryEmail.value.trim());
        }
    } catch (error) { if (!activeUser && !recoveryForm.hidden) authMessage.textContent = t(emailSendErrorMessage(error)); }
    finally { recoveryRequestBusy = false; recoverySend.disabled = recoveryBack.disabled = recoveryEmail.disabled = false; }
});
const googleLogin = createGoogleLogin({ auth: nativeOAuthClient?.auth || supabase.auth, native: isNativeApp(),
    serverUrl: SUPABASE_URL,
    redirectTo: isNativeApp() ? AUTH_REDIRECT_URL : location.origin + location.pathname,
    beforeStart: () => nativeOAuthGate?.clear(),
    open: async (url, native) => { nativeOAuthGate?.remember(url, null); await openAuthBrowser(url, native); },
    onStatus(state, message) {
        authGoogle.disabled = authSubmit.disabled = authSwitch.disabled = state === 'pending';
        if (!activeUser) authMessage.textContent = state === 'pending' ? t('Открываем вход через Google…')
            : state === 'opened' ? t('Завершите вход в окне Google. Если закрыли его, можно попробовать снова.') : t(message);
    }
});
authGoogle.addEventListener('click', () => googleLogin.start());
passwordToggle.addEventListener('click', () => {
    const show = authPassword.type === 'password';
    authPassword.type = show ? 'text' : 'password';
    passwordToggle.textContent = show ? t('Скрыть пароль') : t('Показать пароль');
    passwordToggle.setAttribute('aria-pressed', String(show));
});
const authReturnParams = new URLSearchParams(location.hash.slice(1));
if (authReturnParams.has('error')) {
    authMessage.textContent = authReturnParams.get('error') === 'access_denied'
        ? t('Вход отменён. Можно попробовать снова или войти по почте.')
        : t('Не удалось завершить вход. Попробуйте снова или войдите по почте.');
    history.replaceState(null, '', location.pathname + location.search);
}

let generation = 0;
let ready = false;
let polling = null;
let loadingTicket = null, loadRetry = null, loadDelay = 2000;
function resetLoadRetry() {
    clearTimeout(loadRetry);
    loadRetry = null;
    loadDelay = 2000;
}
let changingAccount = false;

onSaveStatus((message, details) => { mobileUI?.setStatus(message, details); });

function applyState(state) {
    for (const name of Object.keys(todos)) delete todos[name];
    Object.assign(todos, { home: [], today: [], week: [] }, state.todos);
    notes.splice(0, notes.length, ...state.notes);
    toDosManager.changeCurrentProject('home');
    if (!mobileUI) { domManipulator.renderAllToDos(todos, display); domManipulator.renderProjectNames(todos, display); }
    document.querySelectorAll('.nav__selected').forEach(el => el.classList.remove('nav__selected'));
    document.querySelector('.nav').children.item(0).classList.add('nav__selected');
    mobileUI?.render();
    if (ready) reminderEngine?.refresh();
}
function resetScreen() {
    resetLoadRetry();
    ready = false;
    todoApp.hidden = true;
    todoApp.inert = true;
    closeNotebook();
    applyState({ todos: { home: [], today: [], week: [] }, notes: [] });
    addToDoForm.reset();
    editPopup.querySelector('form').reset();
    detailsPopup.querySelector('.details-popup__content').textContent = '';
    addToDoForm.classList.remove('create-new-open');
    editPopup.classList.remove('edit-popup-open');
    detailsPopup.classList.remove('details-popup-open');
    overlayNew.classList.add('overlay-new-invisible');
    editOverlay.classList.add('overlay-edit-invisible');
    detailsOverlay.classList.add('overlay-details-invisible');
}
const retryLoad = document.createElement('button');
retryLoad.dataset.authText = 'Попробовать снова';
retryLoad.type = 'button';
retryLoad.textContent = t('Попробовать снова');
retryLoad.className = 'auth-retry';
retryLoad.hidden = true;
const switchAccount = document.createElement('button');
switchAccount.dataset.authText = 'Войти в другой аккаунт';
switchAccount.type = 'button';
switchAccount.className = 'auth-retry';
switchAccount.textContent = t('Войти в другой аккаунт');
switchAccount.hidden = true;
authMessage.after(retryLoad, switchAccount);
switchAccount.addEventListener('click', () => signOutAccount());
retryLoad.addEventListener('click', () => { if (activeUser) loadAccount(activeUser, generation); });

const checkAccount = createAccountGuard({
    storage: localStorage, fetch: boundedFetch, serverUrl: SUPABASE_URL,
    publicKey: SUPABASE_PUBLIC_KEY, getOwner: () => activeUser,
    async onDeleted(owner) {
        if (activeUser !== owner) return;
        retiredAccounts.add(owner);
        ++generation;
        resetScreen();
        activeUser = null;
        activeUserEmail = '';
        languagePreferences.bindUser(null);
        mobileUI?.setAccount(null);
        await webPush?.setAccount(null);
        const cleaned = await clearDeletedAccount(localStorage, owner, removeCheckpoint);
        const remindersCleared = await reminderEngine?.setAccount(null);
        // Avoid signing out a new account if the user logged in during cleanup.
        if (activeUser) return;
        try { await supabase.auth.signOut({ scope: 'local' }); } catch (_) {}
        if (activeUser) return;
        authScreen.hidden = false;
        authConfirm.hidden = true;
        authTitle.hidden = false;
        authForm.hidden = authSwitch.hidden = false;
        authForm.reset();
        registering = false;
        authSubmit.textContent = t('Войти'); renderAuthCopy();
        authSwitch.textContent = t('Создать аккаунт');
        authPassword.autocomplete = 'current-password';
        authForgot.hidden = false;
        updateGoogleVisibility();
        authMessage.textContent = t(cleaned && remindersCleared !== false
            ? 'Аккаунт удалён на другом устройстве. Локальные записи очищены.'
            : 'Аккаунт удалён. Не удалось полностью очистить данные на устройстве. Очистите данные приложения в настройках телефона.');
        await offerLocalResetAfterDeletion();
    }
});

async function offerLocalResetAfterDeletion() {
    try {
        const result = await resetDeletedAccountData(() => activeUser, t);
        if (!activeUser && result.offered && !result.resetRequested) {
            authMessage.textContent = t('Аккаунт удалён. Локальные записи недоступны, но остатки текста могут оставаться в файлах. Для полной очистки удалите данные приложения в настройках Android.');
        }
    } catch (_) {
        if (!activeUser) authMessage.textContent = t('Аккаунт удалён. Для полной очистки удалите данные приложения в настройках Android.');
    }
}

async function loadAccount(id, ticket) {
    if (ticket !== generation || id !== activeUser || loadingTicket === ticket || ready || changingAccount) return;
    loadingTicket = ticket;
    clearTimeout(loadRetry);
    loadRetry = null;
    retryLoad.disabled = switchAccount.disabled = true;
    authMessage.textContent = t('Открываем ваши записи…');
    try {
        const state = await openNotebook(id, { onWaiting() { if (ticket === generation) authMessage.textContent = t('Блокнот открыт в другой вкладке. Закройте её — здесь он откроется автоматически.'); } });
        if (ticket !== generation || !state) return;
        applyState(state);
        resetLoadRetry();
        ready = true;
        reminderEngine?.refresh();
        authScreen.hidden = true;
        todoApp.hidden = false;
        todoApp.inert = false;
        retryLoad.hidden = switchAccount.hidden = true;
        setTimeout(refreshCloud, 0);
        setTimeout(checkAccount, 0);
    } catch (error) {
        if (ticket !== generation) return;
        closeNotebook();
        authMessage.textContent = error?.code === 'notebook_lock_unavailable' ? t('Не удалось безопасно открыть блокнот. Закройте другие вкладки приложения и попробуйте снова.') : error instanceof SyntaxError || /^(Invalid|Unsupported) (local |notebook)/.test(error?.message || '')
            ? t('Не удалось прочитать сохранённые записи. Данные на устройстве оставлены без изменений. Попробуйте обновить приложение.')
            : t({
                auth: 'Не удалось подтвердить вход. Войдите в аккаунт заново.',
                permission: 'Сервер отклонил доступ к блокноту. Повторите вход; если ошибка останется, обратитесь в поддержку.',
                limited: 'Сервер временно ограничил запросы. Подождите немного и повторите загрузку.',
                server: 'Сервер не смог загрузить блокнот. Попробуйте снова немного позже.',
                request: 'Не удалось обработать запрос загрузки блокнота. Повторите попытку или обратитесь в поддержку.'
            }[syncFailurePhase(error)] || 'Не удалось открыть записи. Проверьте интернет и попробуйте снова. Если это первый вход на устройстве, для загрузки записей нужна сеть.');
        retryLoad.hidden = switchAccount.hidden = false;
        // Only a failed first download needs this path. Cached notebooks open immediately.
        if (['server', 'offline'].includes(syncFailurePhase(error))) {
            loadRetry = setTimeout(() => {
                if (!document.hidden) loadAccount(id, ticket);
            }, loadDelay + Math.round(Math.random() * loadDelay * 0.2));
            loadDelay = Math.min(60000, loadDelay * 2);
        }
    } finally {
        if (loadingTicket === ticket) loadingTicket = null;
        if (ticket === generation) retryLoad.disabled = switchAccount.disabled = false;
    }
}
supabase.auth.onAuthStateChange((_event, session) => {
    const id = session?.user?.id || null;
    if (id && (retiredAccounts.has(id) || isAccountDeleted(localStorage, id))) {
        setTimeout(() => supabase.auth.signOut({ scope: 'local' }).catch(() => {}), 0);
        authMessage.textContent = t('Аккаунт удалён. Не удалось полностью очистить данные на устройстве. Очистите данные приложения в настройках телефона.');
        return;
    }
    if (id) { emailConfirmation.stop(); authPassword.value = ''; }
    // Offline startup can use this device's last authenticated data
    // while Supabase is still trying to refresh an expired access token.
    if (_event === 'INITIAL_SESSION' && !id && readCachedAccount()?.id === activeUser) return;
    languagePreferences.bindUser(session?.user);
    if (id) setTimeout(() => languagePreferences.sync(), 0);
    activeUserEmail = session?.user?.email || '';
    if (session?.user) activeAuthMethods = reauthenticationMethods(session.user);
    if (id === activeUser) return;
    authOperationGeneration++;
    nativePasswordRecovery = null;
    googleReauthPending = null;
    activeUser = id;
    if (id && pendingPushOpen?.owner !== id) pendingPushOpen = null;
    webPush?.setAccount(id);
    mobileUI?.setAccount(id);
    const ticket = ++generation;
    resetScreen();
    reminderEngine?.setAccount(id);
    authScreen.hidden = false;
    authConfirm.hidden = true;
    authTitle.hidden = false;
    authForm.hidden = Boolean(id);
    authSwitch.hidden = Boolean(id);
    recoveryForm.hidden = true;
    renderAuthCopy();
    recoveryForm.reset();
    authForgot.hidden = Boolean(id) || registering;
    updateGoogleVisibility();
    retryLoad.hidden = switchAccount.hidden = true;
    authForm.reset();
    authPassword.type = 'password';
    passwordToggle.textContent = t('Показать пароль');
    passwordToggle.setAttribute('aria-pressed', 'false');
    if (id) authMessage.textContent = t('Открываем ваши записи…');
    else if (_event !== 'INITIAL_SESSION') authMessage.textContent = '';
    // Run database calls outside the Supabase auth callback.
    if (id) setTimeout(() => { if (ticket === generation) loadAccount(id, ticket); }, 0);
});
resetScreen();
createAuthPresentation({ root: authScreen, isRegistering: () => registering, translate: t });

authSwitch.addEventListener('click', () => {
    emailConfirmation.stop();
    registering = !registering;
    authMessage.textContent = '';
    renderAuthCopy();
    authSubmit.textContent = registering ? t('Создать аккаунт') : t('Войти');
    authSwitch.textContent = registering ? t('Уже есть аккаунт? Войти') : t('Создать аккаунт');
    authPassword.autocomplete = registering ? 'new-password' : 'current-password';
    authPassword.minLength = registering ? 8 : 6;
    authForgot.hidden = registering;
});

document.querySelector('#auth-existing-recovery').addEventListener('click', () => {
    const email = authConfirmEmail.textContent;
    authConfirmBack.click();
    document.querySelector('#auth-email').value = email;
    authForgot.click();
});
authConfirmBack.addEventListener('click', () => {
    document.querySelector('#auth-email').value = authConfirmEmail.textContent;
    emailConfirmation.stop();
    authConfirm.hidden = true;
    recoveryForm.hidden = true;
    recoveryForm.reset();
    confirmationStatus = null;
    authForm.hidden = false;
    authSwitch.hidden = false;
    updateGoogleVisibility();
    authTitle.hidden = false;
    authMessage.textContent = '';
    authPassword.value = '';

    registering = false;
    renderAuthCopy();
    authSubmit.textContent = t('Войти');
    authSwitch.textContent = t('Создать аккаунт');
    authPassword.autocomplete = 'current-password';
    authPassword.minLength = 6;
    authForgot.hidden = false;
});
authForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (authSubmit.disabled || authForm.hidden) return;
    const email = document.querySelector('#auth-email').value.trim();
    const password = authPassword.value;
    const signUp = registering;
    authGoogle.disabled = authSubmit.disabled = authSwitch.disabled = true;
    authMessage.textContent = t('Подождите…');
    try {
        const { data, error } = signUp
            ? await supabase.auth.signUp({ email, password, options: { data: { todo_personal_language: getLanguage() }, emailRedirectTo: EMAIL_CONFIRMATION_URL } })
            : await supabase.auth.signInWithPassword({ email, password });
        if (activeUser) return;
        // Use only the sign-up response; never query users from the browser.
        const existingSignup = signUp && (
            (Array.isArray(data?.user?.identities) && data.user.identities.length === 0)
            || ['user_already_exists', 'email_exists'].includes(error?.code)
            || error?.message === 'User already registered');
        if (existingSignup) showEmailNotice('existing', email);
        else if (error && error.code !== 'email_not_confirmed' && error.message !== 'Email not confirmed') authMessage.textContent = t(authErrorMessage(error));
        else if ((signUp && !error && !data?.session) || error?.code === 'email_not_confirmed' || error?.message === 'Email not confirmed') {
            showEmailNotice(signUp ? 'confirmation' : 'unconfirmed', email);
            emailConfirmation.start(email, password);
        }
    } catch (error) { authMessage.textContent = t(authErrorMessage(error)); }
    finally { authGoogle.disabled = authSubmit.disabled = authSwitch.disabled = false; }
});
function showAccountMessage(message) {
    if (ready) mobileUI?.showMessage(message);
    else authMessage.textContent = t(message);
}
async function signOutAccount() {
    if (changingAccount) return;
    changingAccount = true;
    todoApp.inert = true;
    switchAccount.disabled = retryLoad.disabled = true;
    showAccountMessage(t('Сохраняем записи перед выходом…'));
    try {
        if (!await flushNotebook()) {
            const info = getSyncDetails();
            showAccountMessage(info?.conflict
                ? t('Перед выходом сравните две копии блокнота на экране «Сохранение».')
                : info?.localSaved
                    ? t('Записи сохранены на устройстве, но ещё не отправлены в аккаунт. Проверьте интернет, откройте «Сохранение» и нажмите «Синхронизировать сейчас». Затем повторите выход.')
                    : t('Не удалось сохранить последние изменения. Оставьте блокнот открытым, освободите место на устройстве и повторите сохранение.'));
            return;
        }
        if (webPush && !await webPush.disable()) throw new Error('Could not stop notifications');
        const { error } = await supabase.auth.signOut({ scope: 'local' });
        if (error) showAccountMessage(t('Не удалось выйти. Попробуйте снова.'));
    } catch (_) { showAccountMessage(t('Не удалось выйти. Проверьте соединение и попробуйте снова.')); }
    finally { changingAccount = false; todoApp.inert = !ready; switchAccount.disabled = retryLoad.disabled = false; }
}
logout.addEventListener('click', signOutAccount);

async function deleteAccount() {
    if (changingAccount || !activeUser) throw new Error(t('Не удалось удалить аккаунт. Попробуйте снова.'));
    const owner = activeUser;
    changingAccount = true;
    todoApp.inert = true;
    let deleted = false;
    try {
        await requestAccountDeletion(supabase, owner, () => activeUser);
        deleted = true;
        retiredAccounts.add(owner);
        // Stop writers before removing this account's snapshots and drafts.
        if (activeUser === owner) {
            ++generation;
            resetScreen();
            activeUser = null;
            activeUserEmail = '';
            languagePreferences.bindUser(null);
            mobileUI?.setAccount(null);
        await webPush?.setAccount(null);
        }
        const cleaned = await clearDeletedAccount(localStorage, owner, removeCheckpoint);
        const remindersCleared = await reminderEngine?.setAccount(activeUser);
        if (!activeUser) {
            if (webPush && !await webPush.disable()) throw new Error('Could not stop notifications');
        const { error } = await supabase.auth.signOut({ scope: 'local' });
            if (error) throw error;
            authScreen.hidden = false;
            authConfirm.hidden = true;
            authTitle.hidden = false;
            authForm.hidden = authSwitch.hidden = false;
            authForm.reset();
            registering = false;
            authSubmit.textContent = t('Войти'); renderAuthCopy();
            authSwitch.textContent = t('Создать аккаунт');
            authPassword.autocomplete = 'current-password';
            updateGoogleVisibility();
            authMessage.textContent = t(cleaned && remindersCleared !== false ? 'Аккаунт и записи удалены.' : 'Аккаунт удалён. Не удалось полностью очистить данные на устройстве. Очистите данные приложения в настройках телефона.');
            await offerLocalResetAfterDeletion();
        }
    } catch (_) {
        if (!deleted) throw new Error(t('Удаление не подтверждено. Проверьте интернет и повторите попытку.'));
        authScreen.hidden = false;
        authMessage.textContent = t('Аккаунт удалён. Закройте и снова откройте приложение, чтобы завершить выход.');
    } finally { changingAccount = false; todoApp.inert = !ready; }
}

function shouldDeferCloud() {
    return Boolean(document.activeElement?.matches('input, textarea, [contenteditable="true"]')
        || document.querySelector('.create-new-open, .edit-popup-open, .details-popup-open')
        || mobileUI?.isEditing());
}
async function refreshCloud({ reconnect = false } = {}) {
    if (!ready || polling === generation || changingAccount || document.hidden) return;
    const ticket = generation;
    polling = ticket;
    try {
        if (hasPendingChanges()) await flushNotebook({ background: true, reconnect });
        if (ticket !== generation || !ready || changingAccount || hasPendingChanges()) return;
        const state = await readCloudChanges({ checkOnly: shouldDeferCloud, background: true });
        if (state && ticket === generation && ready) applyState(state);
    } finally { if (polling === ticket) polling = null; }
}
function resumeConnection() {
    if (document.hidden || changingAccount || !activeUser) return;
    if (ready) return refreshCloud({ reconnect: true });
    if (loadRetry !== null) return loadAccount(activeUser, generation);
}
setInterval(refreshCloud, 10000);
window.addEventListener('focus', refreshCloud);
// Account validation must also run while editing or waiting to sync offline edits.
setInterval(() => { if (!document.hidden && !changingAccount) checkAccount(); }, 10000);
window.addEventListener('focus', checkAccount);
window.addEventListener('online', checkAccount);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkAccount(); resumeConnection(); } });
if (!isNativeApp()) webPush = createWebPush({
    auth: supabase.auth, fetcher: boundedFetch, serverUrl: SUPABASE_URL, publicKey: SUPABASE_PUBLIC_KEY,
    language: getLanguage, onStatus: value => mobileUI?.setPushStatus(value)
});
reminderEngine = createReminderEngine({
    native: isNativeApp(), plugin: LocalNotifications, storage: localStorage, localize: t,
    getRecords: () => ready && isLocallySaved() ? listEntries(todos, notes) : [],
    isRecordsReady: () => ready && isLocallySaved(),
    onDue: record => mobileUI?.notifyReminder(record),
    onOpen: record => mobileUI?.openReminder(record) ?? false,
    onStatus: value => mobileUI?.setReminderStatus(value)
});
mobileUI = createMobileNotebook({
    root: todoApp, todos, notes, changeLanguage, pickTime: showClockPicker, pickDate: usesNativeDatePicker() ? showDatePicker : null,
    configureWebPush: isNativeApp() ? null : value => value ? webPush.enable() : webPush.disable(),
    persist() {
        const saved = saveNotebook({ todos, notes });
        // The legacy desktop DOM is hidden; render only the active notebook.
        if (!mobileUI) { domManipulator.renderAllToDos(todos, display); domManipulator.renderProjectNames(todos, display); }
        mobileUI?.render();
        reminderEngine.refresh();
        return saved;
    },
    logout: signOutAccount,
    async reauthenticate(password) {
        const owner = activeUser, email = activeUserEmail;
        if (!owner || !email || changingAccount) throw new Error(t('Не удалось войти. Проверьте пароль и соединение.'));
        const operation = ++authOperationGeneration;
        nativePasswordRecovery = null;
        googleReauthPending = null;
        const currentOwner = () => operation === authOperationGeneration ? activeUser : null;
        const temporary = createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: boundedFetch } });
        try {
            await renewAccountSession({ temporaryAuth: temporary.auth, activeAuth: supabase.auth, owner, currentOwner, email, password });
        } catch (error) {
            throw new Error(error.message === 'account_mismatch' ? t('Войдите в тот же аккаунт. Локальные записи не перенесены.') : t(authErrorMessage(error)));
        }
        await flushNotebook();
        mobileUI?.setStatus('', getSyncDetails());
    },
    async resetPassword(password, repeat) {
        const recovery = nativePasswordRecovery;
        if (!recovery || recovery.owner !== activeUser || recovery.saving) throw new Error(t('Не удалось завершить вход. Локальные записи сохранены. Попробуйте снова.'));
        // Invalidate callbacks that started verification before this save.
        // The generation stays advanced after completion or failure as well.
        authOperationGeneration++;
        recovery.saving = true;
        try {
            if (!await recovery.controller.save(password, repeat)) {
                const messages = { short: 'Новый пароль — минимум 8 символов', mismatch: 'Пароли не совпадают.', same: 'Новый пароль должен отличаться от старого.' };
                throw new Error(t(messages[recovery.status] || 'Не удалось изменить пароль. Проверьте соединение и повторите попытку.'));
            }
            if (nativePasswordRecovery === recovery) nativePasswordRecovery = null;
        } finally {
            recovery.saving = false;
        }
    },
    getReauthenticationMethods: () => activeAuthMethods,
    async recoverPassword() {
        const owner = activeUser, email = activeUserEmail;
        if (!owner || !email || changingAccount) throw new Error(t('Не удалось войти. Проверьте пароль и соединение.'));
        const { error } = await confirmationAuth.auth.resetPasswordForEmail(email, { redirectTo: isNativeApp() ? AUTH_REDIRECT_URL : PASSWORD_RESET_URL });
        if (error) throw new Error(t(emailSendErrorMessage(error)));
        if (owner !== activeUser) throw new Error(t('Войдите в тот же аккаунт. Локальные записи не перенесены.'));
    },
    async reauthenticateGoogle() {
        const owner = activeUser;
        if (!owner || changingAccount || googleReauthRunning) throw new Error(t('Не удалось войти. Проверьте пароль и соединение.'));
        authOperationGeneration++;
        nativePasswordRecovery = null;
        const temporary = nativeOAuthClient || createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'todo-personal:reauth-google' }, global: { fetch: boundedFetch } });
        const pending = { owner, temporary, startedAt: Date.now() }; googleReauthPending = pending;
        try {
            const login = createGoogleLogin({ auth: temporary.auth, native: isNativeApp(), serverUrl: SUPABASE_URL,
                redirectTo: isNativeApp() ? AUTH_REDIRECT_URL : location.origin + location.pathname + '?reauth=google',
                beforeStart: () => nativeOAuthGate?.clear(),
                open: async url => {
                    if (owner !== activeUser) throw new Error('account_mismatch');
                    nativeOAuthGate?.remember(url, owner);
                    if (!isNativeApp()) sessionStorage.setItem('todo-personal:reauth-google', JSON.stringify({ owner, startedAt: pending.startedAt }));
                    await openAuthBrowser(url);
                }, onStatus() {} });
            if (!await login.start()) throw new Error(t('Не удалось войти. Проверьте соединение и попробуйте снова.'));
        } catch (error) { if (googleReauthPending === pending) googleReauthPending = null; throw error; }
    },
    deleteAccount,
    configureReminders: async value => {
        if (!value && webPush && !await webPush.disable()) return false;
        return reminderEngine.configure(value);
    },
    enableExactReminders: () => reminderEngine.enableExact(),
    refreshReminders: () => reminderEngine.refresh(),
    getSyncDetails,
    async syncNow() {
        const id = activeUser;
        await flushNotebook();
        if (id !== activeUser) return;
        const state = await readCloudChanges({ checkOnly: shouldDeferCloud });
        if (state && ready && id === activeUser) applyState(state);
        mobileUI?.setStatus('', getSyncDetails());
    },
    inspectConflict,
    async resolveConflict(mode) {
        const id = activeUser;
        const state = await resolveConflict(mode);
        if (state && ready && id === activeUser) { applyState(state); flushNotebook(); }
    },
    canExportNotebook: true,
    getBackupHistory: () => activeUser ? recoveryHistory(localStorage, activeUser) : [],
    deleteBackup(key) {
        if (!activeUser) throw new Error(t('Сначала войдите в аккаунт.'));
        try { removeRecovery(localStorage, activeUser, key); }
        catch (_) { throw new Error(t('Не удалось удалить копию на устройстве. Записи блокнота не изменены.')); }
    },
    async exportNotebook(recovery = false) {
        const owner = activeUser;
        if (!owner || !ready) throw new Error(t('Дождитесь открытия блокнота.'));
        const data = typeof recovery === 'string' ? readRecovery(localStorage, owner, recovery) : recovery ? getRecoveryCopy() : { format: 'todo-personal-backup-v1', owner, exportedAt: new Date().toISOString(), state: getDraft() };
        if (!data) throw new Error(t('Нет сохранённой копии для скачивания.'));
        if (!recovery && !validBackupDates(data.state)) throw new Error(t('Исправьте неверную дату срока или напоминания перед созданием копии.'));
        const raw = JSON.stringify(data, null, 2);
        if (new TextEncoder().encode(raw).length > BACKUP_BYTES) throw new Error(t('Файл слишком большой. Максимальный размер — 8 МБ.'));
        const name = `todo-personal-${recovery ? 'recovery' : 'backup'}-${new Date().toISOString().slice(0, 10)}.json`;
        if (isNativeApp()) {
            try { return await saveNativeBackup({ name, data: raw }); }
            catch (_) { throw new Error(t('Не удалось сохранить файл. Выберите другое место и попробуйте снова.')); }
        }
        const url = URL.createObjectURL(new Blob([raw], { type: 'application/json;charset=utf-8' }));
        const link = document.createElement('a'); link.href = url; link.download = name; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return { cancelled: false };
    },
    async importNotebook(mode, preview) {
        const owner = activeUser;
        if (!owner || !ready) throw new Error(t('Дождитесь открытия блокнота.'));
        if (mode === 'pick') {
            let raw;
            if (isNativeApp()) {
                let file; try { file = await pickNativeBackup(); } catch (_) { throw new Error(t('Не удалось прочитать файл резервной копии.')); }
                if (file.cancelled) return null; raw = file.data;
            } else raw = await pickWebBackup();
            if (raw === null || owner !== activeUser) return null;
            const parsed = parseBackup(raw, owner), current = getDraft();
            return { owner, state: parsed.state, hasOwner: parsed.hasOwner, fingerprint: stable(current), counts: notebookSummary(parsed.state) };
        }
        if (mode !== 'apply' || preview?.owner !== owner) throw new Error(t('Сначала выберите файл для текущего аккаунта.'));
        const current = getDraft();
        if (stable(current) !== preview.fingerprint) throw new Error(t('Блокнот изменился после выбора файла. Выберите файл ещё раз — текущие записи сохранены.'));
        const next = mergeImported(current, preview.state);
        if (stable(next) === stable(current)) return { changed: false };
        const revision = getSyncDetails()?.revision || 0;
        preserveRecovery(localStorage, owner, { state: current, revision }, { state: preview.state, revision });
        if (!saveNotebook(next)) { saveNotebook(current); throw new Error(t('Не удалось сохранить импорт на устройстве. Текущие записи оставлены без изменений.')); }
        applyState(next); await flushNotebook(); return { changed: true };
    },
    getAccount: () => activeUserEmail
});
refreshDeviceTimeFormat().then(() => mobileUI.render());
mobileUI.setAccount(activeUser);
webPush?.setAccount(activeUser);
reminderEngine.setAccount(activeUser);
reminderEngine.start().catch(() => mobileUI.setReminderStatus({ native: isNativeApp(), enabled: false, scheduled: 0, error: t('Не удалось подключить уведомления Android. Попробуйте открыть приложение снова.') }));
function refreshClock() {
    mobileUI.refreshCalendar();
    reminderEngine.refresh();
}
// Recalculate local midnight instead of assuming every day lasts 24 hours.
function scheduleMidnight() {
    const now = new Date(), midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    setTimeout(() => {
        if (!document.hidden) refreshClock();
        scheduleMidnight();
    }, midnight - now);
}
scheduleMidnight();
setInterval(() => { if (!document.hidden) { refreshClock(); languagePreferences.sync(); } }, 15000);
window.addEventListener('focus', refreshClock);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshClock(); });
if (!activeUser) {
    const cached = readCachedAccount();
    if (cached && localStorage.getItem(`todo-personal:local:${cached.id}`)) {
        activeUser = cached.id;
        activeUserEmail = cached.email;
        languagePreferences.bindUser({ id: cached.id }, { cached: true });
        const ticket = ++generation;
        resetScreen();
        mobileUI.setAccount(cached.id);
        webPush?.setAccount(cached.id);
        reminderEngine.setAccount(cached.id);
        authScreen.hidden = false;
        authForm.hidden = true;
        authSwitch.hidden = true;
    updateGoogleVisibility();
        loadAccount(cached.id, ticket);
    }
}
// CSS and the editor's media query handle resizing. Rebuilding the notebook
// here would remove the focused control as the on-screen keyboard closes.
const handleRegularAuthLink = createAuthLinkHandler({ auth: supabase.auth, onStatus(result) {
    if (result === 'pending') authMessage.textContent = t('Завершаем вход…');
    if (result === 'error') {
        authConfirmBack.click();
        authMessage.textContent = t('Не удалось завершить вход. Проверьте соединение и попробуйте снова. Если подтверждаете почту, откройте ссылку из письма ещё раз.');
    }
} });
async function finishNativeSignIn(url) {
    if (nativeOAuthReturning) return nativeOAuthReturning.url === url ? nativeOAuthReturning.promise : false;
    const link = parseAuthLink(url), pending = nativeOAuthGate.read(link, null);
    if (!pending) { authMessage.textContent = t('Начните вход через Google в приложении заново. Записи на устройстве сохранены.'); return false; }
    const operation = authOperationGeneration;
    authGoogle.disabled = authSubmit.disabled = authSwitch.disabled = true;
    authMessage.textContent = t('Завершаем вход…');
    const promise = Promise.resolve().then(async () => {
        try {
            const result = await nativeOAuthClient.auth.exchangeCodeForSession(link.code, link.flowId ? { flowId: link.flowId } : undefined);
            if (operation !== authOperationGeneration || activeUser || result.error || !result.data?.session) throw new Error('incomplete_oauth');
            const verified = await nativeOAuthClient.auth.getUser();
            if (operation !== authOperationGeneration || activeUser || verified.error || verified.data?.user?.id !== result.data.session.user.id) throw new Error('incomplete_oauth');
            const installed = await supabase.auth.setSession({ access_token: result.data.session.access_token, refresh_token: result.data.session.refresh_token });
            if (installed.error) throw installed.error;
            nativeOAuthCompleted = url; return true;
        } catch (_) { if (!activeUser && operation === authOperationGeneration) authMessage.textContent = t('Не удалось завершить вход. Начните вход через Google в приложении заново.'); return false; }
        finally { nativeOAuthReturning = null; nativeOAuthGate.clear(); authGoogle.disabled = authSubmit.disabled = authSwitch.disabled = false; }
    });
    nativeOAuthReturning = { url, promise }; return promise;
}
async function handleAuthLink(url) {
    if (isPasswordResetReturnLink(url)) {
        // Returning from the isolated browser reset never changes an open account.
        if (!activeUser && !recoveryRequestBusy) { authConfirmBack.click(); authPassword.focus(); }
        return true;
    }
    if (nativeOAuthCompleted === url) return true;
    // Android may deliver the same link again while the password request is pending.
    // Keep its controller and disabled form intact until that request finishes.
    if (nativePasswordRecovery?.saving) return false;
    let recoveryTokens = null;
    try { const address = new URL(url); if (address.protocol === 'todopersonal:' && address.hostname === 'auth-callback' && !address.username && !address.password && !address.port && ['', '/'].includes(address.pathname)) recoveryTokens = readRecoveryTokens(address.hash); } catch (_) {}
    if (recoveryTokens && activeUser) {
        if (googleReauthRunning) return false;
        const owner = activeUser;
        const generation = authOperationGeneration;
        const temporary = createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'todo-personal:native-recovery' }, global: { fetch: boundedFetch } });
        googleReauthRunning = true;
        try {
            const result = await temporary.auth.setSession(recoveryTokens);
            if (generation !== authOperationGeneration || activeUser !== owner) return false;
            if (result.error) throw result.error;
            const verified = await temporary.auth.getUser();
            if (generation !== authOperationGeneration || activeUser !== owner) return false;
            if (verified.error) throw verified.error;
            if (activeUser !== owner || result.data?.session?.user?.id !== owner || verified.data?.user?.id !== owner) throw new Error('account_mismatch');
            const recovery = { owner, status: '' };
            recovery.controller = createPasswordRecovery({ auth: temporary.auth, onStatus: value => { recovery.status = value; } });
            const opened = await recovery.controller.open(recoveryTokens);
            if (generation !== authOperationGeneration || activeUser !== owner) return false;
            if (!opened) throw new Error('invalid_recovery');
            // Choosing recovery supersedes earlier sign-in attempts.
            authOperationGeneration++;
            googleReauthPending = null;
            nativePasswordRecovery = recovery; return mobileUI.openPasswordRecovery();
        } catch (error) {
            if (generation !== authOperationGeneration || activeUser !== owner) return false;
            mobileUI.completeReauthentication(t(error.message === 'account_mismatch' ? 'Войдите в тот же аккаунт. Локальные записи не перенесены.' : 'Не удалось завершить вход. Локальные записи сохранены. Попробуйте снова.')); return false;
        }
        finally { googleReauthRunning = false; }
    }

    if (!parseAuthLink(url)) return false;
    if (!activeUser && nativeOAuthClient) return finishNativeSignIn(url);
    if (!activeUser) return handleRegularAuthLink(url);
    // Keep recovery isolated until the user explicitly starts another sign-in.
    if (nativePasswordRecovery?.owner === activeUser) return false;
    if (googleReauthRunning) return false;
    const parsed = parseAuthLink(url);
    if (nativeOAuthClient && parsed?.code && !nativeOAuthGate.read(parsed, activeUser)) { mobileUI.completeReauthentication(t('Вход истёк. Нажмите «Продолжить с Google» ещё раз.')); return false; }
    const operation = authOperationGeneration;
    const pending = googleReauthPending;
    // Even after an Android process restart, never install another user's session over an open notebook.
    const owner = pending?.owner || activeUser;
    if (pending && Date.now() - pending.startedAt > 15 * 60 * 1000) { googleReauthPending = null; mobileUI.completeReauthentication(t('Вход истёк. Нажмите «Продолжить с Google» ещё раз.')); return false; }
    const temporary = pending?.temporary || nativeOAuthClient || createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'todo-personal:reauth-google' }, global: { fetch: boundedFetch } });
    googleReauthRunning = true;
    try {
        await renewAccountFromLink({ url, temporaryAuth: temporary.auth, activeAuth: supabase.auth, owner, currentOwner: () => operation === authOperationGeneration ? activeUser : null });
        if (operation !== authOperationGeneration || activeUser !== owner) return false;
        await flushNotebook();
        if (operation !== authOperationGeneration || activeUser !== owner) return false;
        mobileUI.completeReauthentication(); return true;
    } catch (error) {
        if (operation !== authOperationGeneration || activeUser !== owner) return false;
        mobileUI.completeReauthentication(t(error.message === 'account_mismatch' ? 'Войдите в тот же аккаунт. Локальные записи не перенесены.' : 'Не удалось завершить вход. Локальные записи сохранены. Попробуйте снова.')); return false;
    } finally { googleReauthRunning = false; googleReauthPending = null; if (parsed?.code) nativeOAuthGate?.clear(); }
}
if (!isNativeApp() && new URLSearchParams(location.search).get('reauth') === 'google') {
    const callback = AUTH_REDIRECT_URL + location.hash;
    history.replaceState(null, '', location.pathname);
    // Cached notebook startup finishes asynchronously; do not let the SDK consume OAuth tokens itself.
    setTimeout(async () => {
        let pending; try { pending = JSON.parse(sessionStorage.getItem('todo-personal:reauth-google')); sessionStorage.removeItem('todo-personal:reauth-google'); } catch (_) {}
        if (!pending || pending.owner !== activeUser || Date.now() - pending.startedAt > 15 * 60 * 1000) { mobileUI.showMessage(t('Не удалось завершить вход. Локальные записи сохранены. Попробуйте снова.')); return; }
        await handleAuthLink(callback);
    }, 0);
}
setupNativeApp({ ui: mobileUI, onAuthLink: handleAuthLink, onResume: async () => {
    mobileUI.refreshCalendar();
    const connection = resumeConnection();
    await refreshDeviceTimeFormat();
    reminderEngine.refresh();
    await Promise.all([checkAccount(), connection]);
} }).catch(() => { mobileUI?.showMessage(t('Не удалось подключить функции Android. Закройте и снова откройте приложение.')); });

if (!isNativeApp() && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js', { scope: './' }).then(async registration => {
            if (!registration.active) await navigator.serviceWorker.ready;
            mobileUI?.setOfflineReady(true);
        }).catch(() => mobileUI?.setOfflineReady(false));
    });
} else if (isNativeApp()) mobileUI.setOfflineReady(true);
window.addEventListener('online', resumeConnection);
// A Wi-Fi / cellular handoff can leave navigator.onLine true throughout.
let route = navigator.connection?.type;
navigator.connection?.addEventListener?.('change', () => {
    const next = navigator.connection.type;
    if (route === next) return;
    route = next;
    if (next !== 'none') resumeConnection();
});

// Public documents open outside the native notebook and never replace its state.
document.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-public-page]');
    if (!link) return;
    link.hash = getLanguage();
    if (isNativeApp()) {
        event.preventDefault();
        openAuthBrowser(link.href).catch(() => showAccountMessage(t('Не удалось открыть страницу. Проверьте интернет и попробуйте снова.')));
    }
});

function openPendingPush() {
    if (!pendingPushOpen || !ready) return;
    if (pendingPushOpen.owner !== activeUser) { pendingPushOpen = null; return; }
    const target = listEntries(todos, notes).find(record => record.entry.id === pendingPushOpen.entryId);
    if (!target) {
        // The browser may reopen an older offline snapshot before cloud sync.
        pendingPushOpen.expires ||= Date.now() + 120000;
        if (Date.now() >= pendingPushOpen.expires) pendingPushOpen = null;
        else if (!pendingPushOpen.requested) { pendingPushOpen.requested = true; refreshCloud(); }
        return;
    }
    if (reminderMoment(target.entry)?.toISOString() !== pendingPushOpen.at) { pendingPushOpen = null; return; }
    if (mobileUI.openReminder(target)) pendingPushOpen = null;
}
if (!isNativeApp() && navigator.serviceWorker) {
    const params = new URLSearchParams(location.search);
    if (params.has('push-entry')) {
        pendingPushOpen = { owner: params.get('push-owner'), entryId: params.get('push-entry'), at: params.get('push-at') };
        const clean = new URL(location.href);
        for (const name of ['push-owner', 'push-entry', 'push-at']) clean.searchParams.delete(name);
        history.replaceState(null, '', clean.pathname + clean.search + clean.hash);
    }
    navigator.serviceWorker.addEventListener('message', event => {
        if (event.data?.type !== 'todo-push-open') return;
        pendingPushOpen = { owner: event.data.owner, entryId: event.data.entryId, at: event.data.at };
        openPendingPush();
    });
    setInterval(openPendingPush, 1000);
    window.addEventListener('focus', () => webPush?.refresh());
    setInterval(() => webPush?.refresh(), 6 * 60 * 60000);
}
