import { createThreadDialog } from "./threadOverlayRetention";

const guestShareDialog = createThreadDialog("guest-share:dialog-thread");
export const openGuestShareDialog = guestShareDialog.open;
