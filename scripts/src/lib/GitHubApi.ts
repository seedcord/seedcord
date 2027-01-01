import { RequestError } from '@octokit/request-error';
import { Octokit } from '@octokit/rest';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { limitAsync } from 'es-toolkit/promise/limitAsync';

import type { RestEndpointMethodTypes } from '@octokit/rest';

type PullRequest = RestEndpointMethodTypes['pulls']['get']['response']['data'];
type Release = RestEndpointMethodTypes['repos']['getReleaseByTag']['response']['data'];
type WorkflowRun = RestEndpointMethodTypes['actions']['listWorkflowRuns']['response']['data']['workflow_runs'][number];

interface NewRelease {
    tag: string;
    target: string;
    title: string;
    body: string;
}

const PAGE_SIZE = 100;
// github answers 429 when too many commit lists load at once
const COMMIT_LISTS_AT_ONCE = 4;

// github sends a commit author as {} when it can't link the commit email to an account
const humanLogin = (account: { login?: string; type?: string } | null | undefined): string | undefined =>
    account?.type === 'Bot' ? undefined : account?.login;

export class GitHubApi {
    private readonly octokit: Octokit;
    private readonly repoRef: { owner: string; repo: string };

    constructor(repo: string, token?: string, http: typeof fetch = fetch) {
        const [owner, name] = repo.split('/');
        if (!owner || !name) throw new Error(`GitHubApi needs an "owner/repo", got "${repo}"`);
        this.repoRef = { owner, repo: name };
        this.octokit = new Octokit({ auth: token, request: { fetch: http } });
    }

    pullRequestFiles(pull: number): Promise<RestEndpointMethodTypes['pulls']['listFiles']['response']['data']> {
        return this.octokit.paginate(this.octokit.rest.pulls.listFiles, {
            ...this.repoRef,
            pull_number: pull,
            per_page: PAGE_SIZE
        });
    }

    async fileContents(path: string, ref: string): Promise<string> {
        const { data } = await this.octokit.rest.repos.getContent({ ...this.repoRef, path, ref });
        if (Array.isArray(data) || data.type !== 'file') throw new Error(`${path} at ${ref} isn't a file`);
        return Buffer.from(data.content, 'base64').toString('utf8');
    }

    async pullRequestAuthor(pull: number): Promise<string | undefined> {
        const { user } = await this.pullRequest(pull);
        return humanLogin(user);
    }

    async pullRequest(pull: number): Promise<PullRequest> {
        const { data } = await this.octokit.rest.pulls.get({ ...this.repoRef, pull_number: pull });
        return data;
    }

    async collaboratorRole(login: string): Promise<string> {
        const { data } = await this.octokit.rest.repos.getCollaboratorPermissionLevel({
            ...this.repoRef,
            username: login
        });
        return data.role_name;
    }

    async lastPullRequestRun(workflow: string, sha: string): Promise<WorkflowRun | undefined> {
        const { data } = await this.octokit.rest.actions.listWorkflowRuns({
            ...this.repoRef,
            workflow_id: workflow,
            head_sha: sha,
            event: 'pull_request',
            per_page: 1
        });
        return data.workflow_runs[0];
    }

    async artifactNames(run: number): Promise<string[]> {
        const { data } = await this.octokit.rest.actions.listWorkflowRunArtifacts({ ...this.repoRef, run_id: run });
        return data.artifacts.map(({ name }) => name);
    }

    async requestMissingReviews(pull: number, reviewers: readonly string[]): Promise<void> {
        const current = await this.pullRequest(pull);
        if (current.draft === true || current.state !== 'open') return;

        const reviews = await this.octokit.paginate(this.octokit.rest.pulls.listReviews, {
            ...this.repoRef,
            pull_number: pull,
            per_page: PAGE_SIZE
        });
        const excluded = new Set(
            [
                current.user.login,
                ...(current.requested_reviewers ?? []).map(({ login }) => login),
                ...reviews.map(({ user }) => user?.login)
            ]
                .filter((login) => login !== undefined)
                .map((login) => login.toLowerCase())
        );
        const pending = reviewers.filter((login) => !excluded.has(login.toLowerCase()));
        if (pending.length === 0) return;

        await this.octokit.rest.pulls.requestReviewers({ ...this.repoRef, pull_number: pull, reviewers: pending });
    }

    readonly pullRequestCommitAuthors = limitAsync(async (pull: number): Promise<string[]> => {
        const commits = await this.octokit.paginate(this.octokit.rest.pulls.listCommits, {
            ...this.repoRef,
            pull_number: pull,
            per_page: PAGE_SIZE
        });
        return commits.map(({ author }) => humanLogin(author)).filter((login) => login !== undefined);
    }, COMMIT_LISTS_AT_ONCE);

    async labels(issue: number): Promise<string[]> {
        const labels = await this.octokit.paginate(this.octokit.rest.issues.listLabelsOnIssue, {
            ...this.repoRef,
            issue_number: issue,
            per_page: PAGE_SIZE
        });
        return labels.map(({ name }) => name);
    }

    async addLabels(issue: number, labels: string[]): Promise<void> {
        await this.octokit.rest.issues.addLabels({ ...this.repoRef, issue_number: issue, labels });
    }

    // each deployment's newest status holds the url from the job's environment block
    async deploymentUrls(environment: string): Promise<{ id: number; url: string | undefined }[]> {
        const deployments = await this.octokit.paginate(this.octokit.rest.repos.listDeployments, {
            ...this.repoRef,
            environment,
            per_page: PAGE_SIZE
        });
        return Promise.all(
            deployments.map(async ({ id }) => {
                const { data } = await this.octokit.rest.repos.listDeploymentStatuses({
                    ...this.repoRef,
                    deployment_id: id,
                    per_page: 1
                });
                return { id, url: data[0]?.environment_url };
            })
        );
    }

    async deleteDeployment(id: number): Promise<void> {
        // github refuses to delete a deployment that is still active
        await this.octokit.rest.repos.createDeploymentStatus({ ...this.repoRef, deployment_id: id, state: 'inactive' });
        await this.octokit.rest.repos.deleteDeployment({ ...this.repoRef, deployment_id: id });
    }

    // creating the release also creates its tag on target
    async publishRelease({ tag, target, title, body }: NewRelease): Promise<void> {
        const existing = await this.releaseByTag(tag);
        if (existing === undefined) {
            await this.octokit.rest.repos.createRelease({
                ...this.repoRef,
                tag_name: tag,
                target_commitish: target,
                name: title,
                body
            });
            return;
        }
        if (existing.target_commitish === target) return;

        throw new Error(
            `${tag} already has a release on ${existing.target_commitish}. Delete it, then rerun the job to release ${target}.`
        );
    }

    // returns undefined for a draft because github only finds a published release by its tag
    private async releaseByTag(tag: string): Promise<Release | undefined> {
        try {
            const { data } = await this.octokit.rest.repos.getReleaseByTag({ ...this.repoRef, tag });
            return data;
        } catch (error: unknown) {
            if (error instanceof RequestError && error.status === HttpStatus.NotFound) return undefined;
            throw error;
        }
    }

    async removeLabel(issue: number, label: string): Promise<void> {
        await this.octokit.rest.issues.removeLabel({ ...this.repoRef, issue_number: issue, name: label });
    }
}
