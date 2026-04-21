"""
Photo Processor API — FastAPI endpoint
Run with: uvicorn api.photo_processor:app --port 8001

Accepts Apify Facebook posts JSON, downloads images,
organises them into folders, and uploads to the client's GitHub repo.
"""

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import Any, Optional
import asyncio
import aiohttp
import base64
import json
import os
import re
from datetime import datetime
from pathlib import Path

app = FastAPI(title="Photo Processor")

GITHUB_API = "https://api.github.com"


class ProcessRequest(BaseModel):
    posts: list[dict[str, Any]]
    clientSlug: str
    repoName: str
    githubToken: str
    githubOwner: str


class FolderResult(BaseModel):
    name: str
    title: str
    images: list[str]


class ProcessResponse(BaseModel):
    success: bool
    folders: list[FolderResult]
    total_images: int


def slugify(text: str, max_words: int = 5) -> str:
    words = re.sub(r"[^a-zA-Z0-9\s]", "", text).lower().split()
    return "-".join(words[:max_words]) or "project"


def extract_images_from_post(post: dict) -> list[str]:
    urls = []

    FACEBOOK_CDNS = ("fbcdn.net", "fna.fbcdn.net", "static.xx.fbcdn.net")

    def is_real_photo(url: str) -> bool:
        """True if URL is a real Facebook CDN photo (not a TikTok/external video thumbnail)."""
        if not url or not isinstance(url, str):
            return False
        if not any(cdn in url for cdn in FACEBOOK_CDNS):
            return False
        # Skip animated GIFs used as placeholder icons
        if url.endswith(".gif"):
            return False
        return True

    def _extract_from_media_list(items) -> list[str]:
        """Extract image URLs from an Apify media array.

        Apify facebook-posts-scraper returns media items with:
          - media[].image.uri          — highest quality (real photos)
          - media[].large_share_image.uri — large version
          - media[].thumbnail          — lower res, sometimes TikTok CDN (skip those)
        """
        found = []
        if not isinstance(items, list):
            return found
        for item in items:
            if isinstance(item, str):
                if is_real_photo(item):
                    found.append(item)
                continue
            if not isinstance(item, dict):
                continue

            # Priority 1: image.uri — the highest quality real photo
            img = item.get("image") or {}
            if isinstance(img, dict) and is_real_photo(img.get("uri", "")):
                found.append(img["uri"])
                continue

            # Priority 2: large_share_image.uri
            lsi = item.get("large_share_image") or {}
            if isinstance(lsi, dict) and is_real_photo(lsi.get("uri", "")):
                found.append(lsi["uri"])
                continue

            # Priority 3: thumbnail (only if it's actually a Facebook CDN URL)
            thumb = item.get("thumbnail", "")
            if is_real_photo(thumb):
                found.append(thumb)
                continue

            # Fallback: other common field names
            for subkey in ("url", "src", "imageUrl", "image_url", "fullPicture", "full_picture"):
                val = item.get(subkey, "")
                if is_real_photo(val):
                    found.append(val)
                    break

        return found

    # Direct media array on the post
    urls += _extract_from_media_list(post.get("media") or [])

    # sharedPost.media (shared posts carry their own media)
    shared = post.get("sharedPost") or {}
    if isinstance(shared, dict):
        urls += _extract_from_media_list(shared.get("media") or [])

    # Fallback: legacy field names used by other actors
    for key in ("images", "photos", "attachments"):
        urls += _extract_from_media_list(post.get(key) or [])

    # Top-level image string fields
    for key in ("image", "photo", "picture", "full_picture", "fullPicture", "imageUrl"):
        val = post.get(key, "")
        if val and isinstance(val, str) and val.startswith("http"):
            urls.append(val)

    return list(dict.fromkeys(urls))  # deduplicate, preserve order


def make_folder_name(post: dict, index: int) -> tuple[str, str]:
    text = post.get("text") or post.get("message") or post.get("content") or ""
    text = text.strip()

    if text and len(text) > 5:
        slug = slugify(text, max_words=5)
        title = " ".join(slug.split("-")).title()
        return slug, title

    ts = post.get("time") or post.get("timestamp") or post.get("date") or ""
    if ts:
        try:
            dt = datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
            month_name = dt.strftime("%b").lower()
            return f"{month_name}-{dt.year}-project-{index}", f"{dt.strftime('%B %Y')} Project"
        except Exception:
            pass

    return f"project-{index}", f"Project {index}"


async def download_image(session: aiohttp.ClientSession, url: str) -> Optional[bytes]:
    try:
        async with session.get(url, timeout=aiohttp.ClientTimeout(total=30)) as resp:
            if resp.status == 200:
                return await resp.read()
    except Exception:
        pass
    return None


async def upload_to_github(
    session: aiohttp.ClientSession,
    owner: str,
    repo: str,
    token: str,
    path: str,
    data: bytes,
    message: str,
):
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    encoded = base64.b64encode(data).decode()

    # Check if file exists (get SHA)
    sha = None
    async with session.get(f"{GITHUB_API}/repos/{owner}/{repo}/contents/{path}", headers=headers) as r:
        if r.status == 200:
            existing = await r.json()
            sha = existing.get("sha")

    body = {"message": message, "content": encoded}
    if sha:
        body["sha"] = sha

    async with session.put(
        f"{GITHUB_API}/repos/{owner}/{repo}/contents/{path}",
        headers=headers,
        json=body,
    ) as resp:
        if resp.status not in (200, 201):
            text = await resp.text()
            raise Exception(f"GitHub upload failed ({resp.status}): {text[:200]}")


@app.post("/process", response_model=ProcessResponse)
async def process_photos(req: ProcessRequest):
    if not req.posts:
        raise HTTPException(status_code=400, detail="No posts provided")

    folders: list[FolderResult] = []
    total_images = 0

    async with aiohttp.ClientSession() as session:
        seen_folder_names: dict[str, int] = {}

        for index, post in enumerate(req.posts, start=1):
            image_urls = extract_images_from_post(post)
            print(f"Post {index} keys: {list(post.keys())} — images found: {len(image_urls)}")
            if not image_urls:
                continue

            folder_slug, folder_title = make_folder_name(post, index)

            # Deduplicate folder names
            if folder_slug in seen_folder_names:
                seen_folder_names[folder_slug] += 1
                folder_slug = f"{folder_slug}-{seen_folder_names[folder_slug]}"
            else:
                seen_folder_names[folder_slug] = 1

            uploaded_paths: list[str] = []

            for img_index, img_url in enumerate(image_urls[:10], start=1):  # max 10 per post
                image_data = await download_image(session, img_url)
                if not image_data:
                    continue

                ext = "jpg"
                if "png" in img_url.lower():
                    ext = "png"
                elif "webp" in img_url.lower():
                    ext = "jpg"  # convert webp to jpg filename (content may differ, but acceptable)

                github_path = f"src/assets/{req.clientSlug}/{folder_slug}/{img_index:02d}.{ext}"

                try:
                    await upload_to_github(
                        session,
                        req.githubOwner,
                        req.repoName,
                        req.githubToken,
                        github_path,
                        image_data,
                        f"feat: add photo {github_path}",
                    )
                    uploaded_paths.append(github_path)
                    total_images += 1
                except Exception as e:
                    print(f"Upload failed for {github_path}: {e}")
                    continue

                # Small delay to avoid hitting GitHub rate limits
                await asyncio.sleep(0.3)

            if uploaded_paths:
                folders.append(FolderResult(
                    name=folder_slug,
                    title=folder_title,
                    images=uploaded_paths,
                ))

    return ProcessResponse(success=True, folders=folders, total_images=total_images)


@app.get("/health")
def health():
    return {"status": "ok"}
