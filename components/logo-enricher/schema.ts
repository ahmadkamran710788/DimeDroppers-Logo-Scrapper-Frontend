import * as yup from "yup";
import { ACCEPTED_EXTENSIONS, MAX_FILE_BYTES } from "./constants";

export const uploadSchema = yup.object({
  file: yup
    .mixed<File>()
    .required("Choose a spreadsheet to upload")
    .test("ext", `File must be one of: ${ACCEPTED_EXTENSIONS.join(", ")}`, (file) =>
      file ? ACCEPTED_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext)) : false
    )
    .test("size", "File must be smaller than 10 MB", (file) =>
      file ? file.size <= MAX_FILE_BYTES : false
    ),
});
