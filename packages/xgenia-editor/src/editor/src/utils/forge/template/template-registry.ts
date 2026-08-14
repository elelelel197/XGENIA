import { platform, filesystem } from '@xgenia/platform';

import { ITemplateProvider, TemplateItem, TemplateListFilter } from './template';

export interface TemplateDownloadOptions {
  templateUrl: string;
  // silent?: boolean;
}

/**
 * @example List templates
 * ```ts
 *  const templates = await templateRegistry.list({});
 * ```
 *
 * @example Download a template
 * ```ts
 *  const templateUrl = "https:://my-template.url/template.zip";
 *  const zipPath = await templateRegistry.download({ templateUrl });
 * ```
 */
export class TemplateRegistry {
  constructor(public readonly providers: ITemplateProvider[]) {}

  public async list(options: TemplateListFilter): Promise<ReadonlyArray<TemplateItem>> {
    let collection: TemplateItem[] = [];

    for (let index = 0; index < this.providers.length; index++) {
      const provider = this.providers[index];
      try {
        const response = await provider.list(options);
        if (response.length > 0) {
          collection = [...collection, ...response];
        }
      } catch (error: any) {
        console.error(`Error when listing templates via '${provider.name}' provider`);
        console.error(error);
      }
    }

    return collection;
  }

  /**
   * Download a project template.
   */
  public async download({ templateUrl }: TemplateDownloadOptions): Promise<string> {
    const templateDir = platform.getUserDataPath() + '/projecttemplates';

    const templateName = templateUrl.replace(/[:\/?=]/g, '-');
    const templatePath = templateDir + '/' + templateName;
    const templateZipPath = templatePath + '-unzipped';
    const cachedProjectPath = filesystem.join(templateZipPath, 'project.json');

    if (!filesystem.exists(templateZipPath) || !filesystem.exists(cachedProjectPath)) {
      // An interrupted extraction can leave an empty directory behind. Do not
      // accept a template cache unless it contains the project entry point.
      if (filesystem.exists(templateZipPath)) {
        filesystem.removeDirRecursive(templateZipPath);
      }

      await filesystem.makeDirectory(templateDir);

      // Keep a completed archive so an incomplete extraction can be retried
      // without downloading the same template again.
      if (!filesystem.exists(templatePath)) {
        await this.downloadViaProvider(templateUrl, templatePath);
      }

      try {
        await filesystem.makeDirectory(templateZipPath);
        await filesystem.unzipUrl(templatePath, templateZipPath);

        if (!filesystem.exists(cachedProjectPath)) {
          throw new Error(`Template archive does not contain project.json: '${templateUrl}'`);
        }
      } catch (error) {
        if (filesystem.exists(templateZipPath)) {
          filesystem.removeDirRecursive(templateZipPath);
        }
        throw error;
      }
    }

    return templateZipPath;
  }

  private async downloadViaProvider(templateUrl: string, destination: string) {
    for (let index = 0; index < this.providers.length; index++) {
      const provider = this.providers[index];
      try {
        if (await provider.canDownload(templateUrl)) {
          await provider.download(templateUrl, destination, () => {
            // TODO: Handle progress (not something we did in the older version)
          });
          return;
        }
      } catch (error: any) {
        console.error(`Error when downloading template via '${provider.name}' provider`);
        console.error(error);
      }
    }

    throw new Error(`Cannot find a valid template provider for: '${templateUrl}'`);
  }
}
