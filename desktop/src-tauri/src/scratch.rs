//! Per-action heap for QuickJS. Dropping a runtime releases all its pages,
//! without trimming the app working set or touching memory owned by WebView2.
use rquickjs::allocator::Allocator;
use std::ptr::null_mut;
use windows_sys::Win32::{Foundation::HANDLE, System::Memory::*};

pub struct Scratch(HANDLE);
// The 16-byte prefix preserves Windows x64 heap alignment. The size callback
// receives no allocator reference, so retain the requested payload length.
const PREFIX: usize = 16;
impl Scratch {
    pub fn new() -> Option<Self> {
        let heap = unsafe { HeapCreate(0, 0, 0) };
        if heap.is_null() {
            None
        } else {
            Some(Self(heap))
        }
    }
    fn allocate(&self, len: usize, zero: bool) -> *mut u8 {
        let Some(bytes) = len.checked_add(PREFIX) else {
            return null_mut();
        };
        if len == 0 || bytes > isize::MAX as usize {
            return null_mut();
        }
        unsafe {
            let base =
                HeapAlloc(self.0, if zero { HEAP_ZERO_MEMORY } else { 0 }, bytes).cast::<u8>();
            if base.is_null() {
                return null_mut();
            }
            base.cast::<usize>().write(len);
            base.add(PREFIX)
        }
    }
}
impl Drop for Scratch {
    fn drop(&mut self) {
        unsafe {
            HeapDestroy(self.0);
        }
    }
}
// SAFETY: Each runtime owns a separate heap until it frees its last allocation.
// All pointers passed to Windows are the original heap addresses. Returned
// pointers are aligned, with len writable bytes following the hidden prefix.
unsafe impl Allocator for Scratch {
    fn alloc(&mut self, len: usize) -> *mut u8 {
        self.allocate(len, false)
    }
    fn calloc(&mut self, count: usize, len: usize) -> *mut u8 {
        match count.checked_mul(len) {
            Some(bytes) => self.allocate(bytes, true),
            None => null_mut(),
        }
    }
    unsafe fn dealloc(&mut self, p: *mut u8) {
        if !p.is_null() {
            HeapFree(self.0, 0, p.sub(PREFIX).cast());
        }
    }
    unsafe fn usable_size(p: *mut u8) -> usize {
        if p.is_null() {
            0
        } else {
            p.sub(PREFIX).cast::<usize>().read()
        }
    }
    unsafe fn realloc(&mut self, p: *mut u8, len: usize) -> *mut u8 {
        if p.is_null() {
            return self.alloc(len);
        }
        if len == 0 {
            self.dealloc(p);
            return null_mut();
        }
        let Some(bytes) = len.checked_add(PREFIX) else {
            return null_mut();
        };
        if bytes > isize::MAX as usize {
            return null_mut();
        }
        let base = HeapReAlloc(self.0, 0, p.sub(PREFIX).cast(), bytes).cast::<u8>();
        if base.is_null() {
            return null_mut();
        }
        base.cast::<usize>().write(len);
        base.add(PREFIX)
    }
}
#[test]
fn scratch_lifetime() {
    for _ in 0..16 {
        let mut heap = Scratch::new().unwrap();
        assert!(heap.calloc(usize::MAX, 2).is_null());
        unsafe {
            let p = heap.calloc(17, 3);
            assert!(!p.is_null());
            assert_eq!((p as usize) % 16, 0);
            assert_eq!(Scratch::usable_size(p), 51);
            assert!(std::slice::from_raw_parts(p, 51).iter().all(|&v| v == 0));
            p.write(42);
            assert!(heap.realloc(p, usize::MAX).is_null());
            let q = heap.realloc(p, 1024 * 1024);
            assert!(!q.is_null());
            assert_eq!(q.read(), 42);
            let r = heap.realloc(q, 12);
            assert!(!r.is_null());
            assert_eq!(r.read(), 42);
            assert_eq!(Scratch::usable_size(r), 12);
            heap.dealloc(r);
        }
    }
}
