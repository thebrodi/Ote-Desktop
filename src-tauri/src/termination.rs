// Some OS termination requests bypass Tauri's window close event. Bounce them
// back to the main window. The editor owns the save decision and quit_app
// handles locked projects and final backups.
use std::sync::OnceLock;
use tauri::{AppHandle, Manager};

static APP: OnceLock<AppHandle> = OnceLock::new();

pub fn install(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    APP.set(app.clone())
        .map_err(|_| "Quit handler already installed")?;
    platform::install(app)
}

fn request() -> bool {
    let Some(main) = APP.get().and_then(|app| app.get_webview_window("main")) else {
        return false;
    };
    let _ = main.unminimize();
    let _ = main.set_focus();
    let _ = main.close();
    true
}

#[cfg(target_os = "macos")]
mod platform {
    use objc2::{
        ffi::class_addMethod,
        runtime::{AnyClass, AnyObject, Imp, Sel},
        sel, MainThreadMarker,
    };
    use objc2_app_kit::{NSApplication, NSApplicationTerminateReply as Reply};

    extern "C-unwind" fn should_terminate(_: &AnyObject, _: Sel, _: &NSApplication) -> Reply {
        // AppKit would otherwise terminate immediately on Dock → Quit.
        // Cancel this attempt while Ote checks open editors asynchronously.
        if super::request() {
            Reply::TerminateCancel
        } else {
            Reply::TerminateNow
        }
    }

    pub fn install(_: &tauri::AppHandle) -> Result<(), Box<dyn std::error::Error>> {
        let mtm = MainThreadMarker::new().ok_or("Expected the AppKit thread")?;
        let app = NSApplication::sharedApplication(mtm);
        let delegate = app.delegate().ok_or("Missing application delegate")?;
        let object: &AnyObject = (*delegate).as_ref();
        let class = object.class();
        let selector = sel!(applicationShouldTerminate:);
        // Tao 0.38 omits this optional delegate method. Only add the missing
        // method, never replace an existing implementation. On 64-bit macOS
        // the reply is NSUInteger, followed by self, selector and application.
        if class.responds_to(selector) {
            return Err("Application delegate already handles termination".into());
        }
        // SAFETY: this is the live delegate's class on the main thread.
        // The method's ABI matches Q@:@ and the callback lives for the process.
        let installed = unsafe {
            let callback: extern "C-unwind" fn(&AnyObject, Sel, &NSApplication) -> Reply =
                should_terminate;
            class_addMethod(
                std::ptr::from_ref::<AnyClass>(class).cast_mut(),
                selector,
                std::mem::transmute::<
                    extern "C-unwind" fn(&AnyObject, Sel, &NSApplication) -> Reply,
                    Imp,
                >(callback),
                c"Q@:@".as_ptr(),
            )
        };
        if !installed.as_bool() {
            return Err("Could not register the application quit handler".into());
        }
        Ok(())
    }
}

#[cfg(windows)]
mod platform {
    use super::{Manager, APP};
    use crate::CloseGuard;
    use windows_sys::Win32::{
        Foundation::{HWND, LPARAM, LRESULT, WPARAM},
        UI::{
            Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
            WindowsAndMessaging::{WM_NCDESTROY, WM_QUERYENDSESSION},
        },
    };

    unsafe extern "system" fn session(
        hwnd: HWND,
        message: u32,
        w: WPARAM,
        l: LPARAM,
        id: usize,
        _: usize,
    ) -> LRESULT {
        // Answer synchronously. Do not block a clean shutdown or wait on a
        // webview inside the window procedure. Windows can still force exit.
        if message == WM_QUERYENDSESSION {
            if let Some(app) = APP.get() {
                let pending = app
                    .state::<CloseGuard>()
                    .1
                    .try_lock()
                    .map_or(true, |s| !s.is_empty());
                if pending {
                    let _ = app.run_on_main_thread(|| {
                        super::request();
                    });
                    return 0;
                }
            }
        }
        if message == WM_NCDESTROY {
            RemoveWindowSubclass(hwnd, Some(session), id);
        }
        DefSubclassProc(hwnd, message, w, l)
    }

    pub fn install(app: &tauri::AppHandle) -> Result<(), Box<dyn std::error::Error>> {
        let main = app
            .get_webview_window("main")
            .ok_or("Missing main window")?;
        // SAFETY: setup runs on the window thread. The function is static,
        // uses no borrowed data and unregisters at WM_NCDESTROY.
        if unsafe { SetWindowSubclass(main.hwnd()?.0, Some(session), 1, 0) } == 0 {
            return Err("Could not register the Windows session handler".into());
        }
        Ok(())
    }
}
