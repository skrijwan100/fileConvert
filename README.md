# FileFrame

FileFrame is a browser-based file-to-image converter built with React, Vite, and Tailwind CSS.

This software owner is SK Rijwan

```sh
npm install
npm run dev
```

Choose or drop a batch of files, then select **Download ZIP** after conversion. Each document page becomes a JPG. Image inputs produce one JPG each, with the first frame used for animated images.

Supported formats include PDF, DOC, DOCX, ODT, RTF, TXT, XLS, XLSX, PPT, PPTX, JPG, PNG, WebP, BMP, GIF, and AVIF. Password-protected files must be unlocked before conversion.

In the **A4 Picture Combiner** tab, add two pictures and preview the result. FileFrame compares side-by-side and top-and-bottom layouts, keeps both pictures in their original proportions, and downloads one portrait A4 JPG.

Each JPG is between 102,400 and 300,000 bytes, so it falls in the 100–300 KB range in both decimal and binary file-size displays. The app lowers JPEG quality and resolution as needed. For images below the minimum, it adds JPEG metadata while leaving the rendered pixels intact.

## Production build

```sh
npm run build
npm run preview
```

Office files use a local [LibreOffice WebAssembly engine](https://github.com/eze-paz/libreoffice-wasm) and require a browser with WebAssembly JSPI support, such as current Chrome or Edge. The setup downloads the engine, and the browser loads it only when converting an Office file. The browser downloads the engine assets from the same server that serves the app. User files stay in the browser.