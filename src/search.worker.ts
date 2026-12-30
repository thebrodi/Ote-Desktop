import { search } from "./analysis";
self.onmessage = ({ data }) => {
  try {
    self.postMessage({ hits: search(data.docs, data.options) });
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
