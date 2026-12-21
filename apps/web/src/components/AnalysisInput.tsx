import React, { useState } from "react";
import type { AnalysisRequest } from "@vajra/contracts";
import type { VajraTransport } from "../api/transport.js";
import {
  buildAnalysisRequest,
  type FormValidationErrors,
} from "../utils/validation.js";
import { Button } from "./Common.js";

export interface AnalysisInputProps {
  transport: VajraTransport;
  onSubmit: (request: AnalysisRequest) => Promise<void>;
  isSubmitting: boolean;
}

export const AnalysisInput: React.FC<AnalysisInputProps> = ({
  transport,
  onSubmit,
  isSubmitting,
}) => {
  const [artifactKind, setArtifactKind] = useState<"npm" | "upload">("npm");
  const [npmName, setNpmName] = useState("");
  const [npmVersion, setNpmVersion] = useState("");
  const [packageFile, setPackageFile] = useState<File | null>(null);
  const [uploadPackageId, setUploadPackageId] = useState("");
  const [isUploadingPackage, setIsUploadingPackage] = useState(false);

  const [sourceKind, setSourceKind] = useState<"auto" | "github" | "upload">(
    "auto",
  );
  const [githubUrl, setGithubUrl] = useState("");
  const [githubCommit, setGithubCommit] = useState("");
  const [packageRoot, setPackageRoot] = useState("");
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [uploadSourceId, setUploadSourceId] = useState("");
  const [isUploadingSource, setIsUploadingSource] = useState(false);

  const [errors, setErrors] = useState<FormValidationErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handlePackageFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadPackageId("");
    setPackageFile(file);
    setIsUploadingPackage(true);
    setErrors((prev) => ({ ...prev, uploadPackageId: undefined }));
    try {
      const res = await transport.uploadFile(file, "package");
      setUploadPackageId(res.uploadId);
    } catch (err: any) {
      setErrors((prev) => ({
        ...prev,
        uploadPackageId: err.message || "Failed to upload package archive.",
      }));
    } finally {
      setIsUploadingPackage(false);
    }
  };

  const handleSourceFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadSourceId("");
    setSourceFile(file);
    setIsUploadingSource(true);
    setErrors((prev) => ({ ...prev, uploadSourceId: undefined }));
    try {
      const res = await transport.uploadFile(file, "source");
      setUploadSourceId(res.uploadId);
    } catch (err: any) {
      setErrors((prev) => ({
        ...prev,
        uploadSourceId: err.message || "Failed to upload source archive.",
      }));
    } finally {
      setIsUploadingSource(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const { request, errors: validationErrors } = buildAnalysisRequest({
      artifactKind,
      npmName,
      npmVersion,
      uploadPackageId,
      sourceKind,
      githubUrl,
      githubCommit,
      packageRoot,
      uploadSourceId,
    });

    if (validationErrors && Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    if (!request) return;

    setErrors({});
    try {
      await onSubmit(request);
    } catch (err: any) {
      setSubmitError(err.message || "Failed to submit analysis request.");
    }
  };

  return (
    <section
      className="card analysis-input-card"
      aria-labelledby="input-heading"
    >
      <div className="card-header">
        <div>
          <small className="eyebrow">Package review</small>
          <h2 id="input-heading" className="card-title">
            Check a package
          </h2>
          <p className="card-subtitle">
            See which files changed between the source and the published
            release.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate>
        {/* Section 1: Published Package Artifact */}
        <fieldset className="form-section">
          <legend className="section-legend">1. Choose a release</legend>

          <div
            className="segmented-control"
            role="radiogroup"
            aria-label="Artifact Mode"
          >
            <button
              type="button"
              role="radio"
              aria-checked={artifactKind === "npm"}
              className={`segment-btn ${artifactKind === "npm" ? "active" : ""}`}
              onClick={() => setArtifactKind("npm")}
            >
              npm registry
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={artifactKind === "upload"}
              className={`segment-btn ${artifactKind === "upload" ? "active" : ""}`}
              onClick={() => setArtifactKind("upload")}
            >
              Upload .tgz
            </button>
          </div>

          {artifactKind === "npm" && !npmName && !npmVersion && (
            <button
              type="button"
              className="sample-link"
              disabled={isSubmitting}
              onClick={() => {
                setNpmName("is-number");
                setNpmVersion("7.0.0");
                setErrors({});
                setSubmitError(null);
              }}
            >
              Try an example · is-number@7.0.0
            </button>
          )}
          {artifactKind === "npm" ? (
            <div className="form-grid-2">
              <div className="form-field">
                <label htmlFor="npm-name" className="field-label">
                  Package Name <span className="req">*</span>
                </label>
                <input
                  id="npm-name"
                  type="text"
                  className={`text-input ${errors.npmName ? "has-error" : ""}`}
                  placeholder="e.g. lodash or @scope/package"
                  value={npmName}
                  onChange={(e) => {
                    setNpmName(e.target.value);
                    if (errors.npmName)
                      setErrors((prev) => ({ ...prev, npmName: undefined }));
                  }}
                  disabled={isSubmitting}
                  autoComplete="off"
                  spellCheck={false}
                />
                {errors.npmName ? (
                  <span className="field-error" role="alert">
                    {errors.npmName}
                  </span>
                ) : (
                  <span className="field-hint">
                    Scoped names supported (e.g. @org/pkg)
                  </span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="npm-version" className="field-label">
                  Exact Version <span className="req">*</span>
                </label>
                <input
                  id="npm-version"
                  type="text"
                  className={`text-input ${errors.npmVersion ? "has-error" : ""}`}
                  placeholder="e.g. 1.0.0"
                  value={npmVersion}
                  onChange={(e) => {
                    setNpmVersion(e.target.value);
                    if (errors.npmVersion)
                      setErrors((prev) => ({ ...prev, npmVersion: undefined }));
                  }}
                  disabled={isSubmitting}
                  autoComplete="off"
                  spellCheck={false}
                />
                {errors.npmVersion ? (
                  <span className="field-error" role="alert">
                    {errors.npmVersion}
                  </span>
                ) : (
                  <span className="field-hint">
                    Must be exact semver; no range characters (^, ~)
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="form-field">
              <label htmlFor="pkg-upload" className="field-label">
                Upload Package Tarball (.tgz) <span className="req">*</span>
              </label>
              <div className="upload-box">
                <input
                  id="pkg-upload"
                  type="file"
                  accept=".tgz,.tar.gz,application/gzip,application/x-tar"
                  onChange={handlePackageFileChange}
                  disabled={isSubmitting || isUploadingPackage}
                  className="file-input"
                />
                {packageFile && (
                  <div className="file-info">
                    <span className="file-name">{packageFile.name}</span>
                    <span className="file-size">
                      ({(packageFile.size / 1024).toFixed(1)} KB)
                    </span>
                    {uploadPackageId && (
                      <span className="upload-badge">Uploaded</span>
                    )}
                  </div>
                )}
              </div>
              {errors.uploadPackageId && (
                <span className="field-error" role="alert">
                  {errors.uploadPackageId}
                </span>
              )}
            </div>
          )}
        </fieldset>

        {/* Section 2: Source Code Location */}
        <fieldset className="form-section">
          <legend className="section-legend">2. Choose the source</legend>

          <div
            className="segmented-control"
            role="radiogroup"
            aria-label="Source Mode"
          >
            <button
              type="button"
              role="radio"
              aria-checked={sourceKind === "auto"}
              className={`segment-btn ${sourceKind === "auto" ? "active" : ""}`}
              onClick={() => setSourceKind("auto")}
            >
              Find automatically
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={sourceKind === "github"}
              className={`segment-btn ${sourceKind === "github" ? "active" : ""}`}
              onClick={() => setSourceKind("github")}
            >
              GitHub commit
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={sourceKind === "upload"}
              className={`segment-btn ${sourceKind === "upload" ? "active" : ""}`}
              onClick={() => setSourceKind("upload")}
            >
              Upload source
            </button>
          </div>

          {sourceKind === "auto" && (
            <div className="info-callout">
              <p>
                VAJRA looks for the matching commit or release tag. If the match
                is uncertain, the report explains what could not be verified.
              </p>
            </div>
          )}

          {sourceKind === "github" && (
            <div className="form-stack">
              <div className="form-grid-2">
                <div className="form-field">
                  <label htmlFor="github-url" className="field-label">
                    GitHub Repository URL <span className="req">*</span>
                  </label>
                  <input
                    id="github-url"
                    type="url"
                    className={`text-input ${errors.githubUrl ? "has-error" : ""}`}
                    placeholder="https://github.com/owner/repository"
                    value={githubUrl}
                    onChange={(e) => {
                      setGithubUrl(e.target.value);
                      if (errors.githubUrl)
                        setErrors((prev) => ({
                          ...prev,
                          githubUrl: undefined,
                        }));
                    }}
                    disabled={isSubmitting}
                    spellCheck={false}
                  />
                  {errors.githubUrl && (
                    <span className="field-error" role="alert">
                      {errors.githubUrl}
                    </span>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="github-commit" className="field-label">
                    Exact Git Commit SHA <span className="req">*</span>
                  </label>
                  <input
                    id="github-commit"
                    type="text"
                    maxLength={40}
                    className={`text-input font-mono ${errors.githubCommit ? "has-error" : ""}`}
                    placeholder="40-hex-character commit hash"
                    value={githubCommit}
                    onChange={(e) => {
                      setGithubCommit(e.target.value);
                      if (errors.githubCommit)
                        setErrors((prev) => ({
                          ...prev,
                          githubCommit: undefined,
                        }));
                    }}
                    disabled={isSubmitting}
                    spellCheck={false}
                  />
                  {errors.githubCommit ? (
                    <span className="field-error" role="alert">
                      {errors.githubCommit}
                    </span>
                  ) : (
                    <span className="field-hint">
                      Full 40-character commit hash required
                    </span>
                  )}
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="package-root-gh" className="field-label">
                  Monorepo Package Root (Optional)
                </label>
                <input
                  id="package-root-gh"
                  type="text"
                  className={`text-input ${errors.packageRoot ? "has-error" : ""}`}
                  placeholder="e.g. packages/core (leave blank if package is at root)"
                  value={packageRoot}
                  onChange={(e) => {
                    setPackageRoot(e.target.value);
                    if (errors.packageRoot)
                      setErrors((prev) => ({
                        ...prev,
                        packageRoot: undefined,
                      }));
                  }}
                  disabled={isSubmitting}
                  spellCheck={false}
                />
                {errors.packageRoot && (
                  <span className="field-error" role="alert">
                    {errors.packageRoot}
                  </span>
                )}
              </div>
            </div>
          )}

          {sourceKind === "upload" && (
            <div className="form-stack">
              <div className="form-field">
                <label htmlFor="source-upload" className="field-label">
                  Upload source (.tgz / .tar.gz) <span className="req">*</span>
                </label>
                <div className="upload-box">
                  <input
                    id="source-upload"
                    type="file"
                    accept=".tar.gz,.tgz"
                    onChange={handleSourceFileChange}
                    disabled={isSubmitting || isUploadingSource}
                    className="file-input"
                  />
                  {sourceFile && (
                    <div className="file-info">
                      <span className="file-name">{sourceFile.name}</span>
                      <span className="file-size">
                        ({(sourceFile.size / 1024).toFixed(1)} KB)
                      </span>
                      {uploadSourceId && (
                        <span className="upload-badge">Uploaded</span>
                      )}
                    </div>
                  )}
                </div>
                {errors.uploadSourceId && (
                  <span className="field-error" role="alert">
                    {errors.uploadSourceId}
                  </span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="package-root-up" className="field-label">
                  Monorepo Package Root (Optional)
                </label>
                <input
                  id="package-root-up"
                  type="text"
                  className={`text-input ${errors.packageRoot ? "has-error" : ""}`}
                  placeholder="e.g. packages/core (leave blank if package is at root)"
                  value={packageRoot}
                  onChange={(e) => {
                    setPackageRoot(e.target.value);
                    if (errors.packageRoot)
                      setErrors((prev) => ({
                        ...prev,
                        packageRoot: undefined,
                      }));
                  }}
                  disabled={isSubmitting}
                  spellCheck={false}
                />
                {errors.packageRoot && (
                  <span className="field-error" role="alert">
                    {errors.packageRoot}
                  </span>
                )}
              </div>
            </div>
          )}
        </fieldset>

        {submitError && (
          <div className="banner banner-error mb-4" role="alert">
            {submitError}
          </div>
        )}

        <div className="form-actions">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            isLoading={isSubmitting || isUploadingPackage || isUploadingSource}
            disabled={isSubmitting || isUploadingPackage || isUploadingSource}
          >
            {isSubmitting ? "Submitting Analysis…" : "Compare files"}
          </Button>
          <span className="action-hint">
            Checks files without running package scripts.
          </span>
        </div>
      </form>
    </section>
  );
};
