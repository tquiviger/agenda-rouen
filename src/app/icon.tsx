import { iconResponse } from "./icon-art";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return iconResponse(512, 112);
}
