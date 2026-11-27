export interface AppInfo {
  dataDir: string;
  libraryDir: string;
  booksDir: string;
  cacheDir: string;
  thumbnailsDir: string;
  tempDir: string;
  version: string;
  /** True when the data folder lives next to the executable. */
  portable?: boolean;
}

export interface FileInfo {
  path: string;
  name: string;
  size: number;
  modified: number;
}

export interface ExportAssetRef {
  sourcePath: string;
  internalPath: string;
}

export interface PtbookArchiveInfo {
  manifestJson: string;
  hasAssets: boolean;
  entries: string[];
}

export interface ExtractedPtbook {
  manifestJson: string;
  hasAssets: boolean;
  assets: { internalPath: string; savedPath: string }[];
}
