"""用户 ↔ GeneT Research profile 同生命周期同步。"""

from __future__ import annotations

import contextlib
import os
from pathlib import Path
from typing import Iterator

from .config import CLONE_FROM_DEFAULT, PROFILE_PREFIX


def profile_name_for_username(username: str) -> str:
    # profile 规则：小写、数字、_- ，最长 64
    base = f"{PROFILE_PREFIX}{username.lower()}"
    return base[:64]


def _profiles():
    # 延迟导入，避免未安装 hermes 时整包失败
    from hermes_cli import profiles as profiles_mod

    return profiles_mod


@contextlib.contextmanager
def profile_home_scope(profile_name: str) -> Iterator[Path]:
    """在当前任务上下文中把 get_hermes_home() 绑到该 profile。"""
    from hermes_constants import reset_hermes_home_override, set_hermes_home_override

    profiles = _profiles()
    home = Path(profiles.get_profile_dir(profile_name))
    if not home.is_dir():
        raise FileNotFoundError(f"GeneT profile 不存在: {profile_name} ({home})")

    token = set_hermes_home_override(str(home))
    old_env = os.environ.get("HERMES_HOME")
    os.environ["HERMES_HOME"] = str(home)
    try:
        yield home
    finally:
        reset_hermes_home_override(token)
        if old_env is None:
            os.environ.pop("HERMES_HOME", None)
        else:
            os.environ["HERMES_HOME"] = old_env


def create_user_profile(username: str) -> tuple[str, Path]:
    """创建与用户同生命周期的 GeneT profile（clone 默认配置以便可用模型）。"""
    profiles = _profiles()
    name = profile_name_for_username(username)
    if profiles.profile_exists(name):
        raise FileExistsError(f"GeneT profile 已存在: {name}")

    kwargs: dict = {}
    if CLONE_FROM_DEFAULT:
        # clone_config=True 且 clone_from=None → 从当前 active / default home 拷 config
        kwargs["clone_config"] = True
        default_home = Path.home() / ".hermes"
        if (default_home / "config.yaml").is_file() or (default_home / ".env").is_file():
            kwargs["clone_from"] = "default"
        # 若 default 目录不存在，create_profile 在 clone_from=default 时会失败；
        # 退化为空 profile + 用户后续自己配。
        try:
            path = profiles.create_profile(name, **kwargs)
        except FileNotFoundError:
            path = profiles.create_profile(name)
    else:
        path = profiles.create_profile(name)

    # 用户隔离上传目录（agent 可直接读）
    uploads = Path(path) / "workspace" / "uploads"
    uploads.mkdir(parents=True, exist_ok=True)
    return name, Path(path)


def delete_user_profile(profile_name: str) -> None:
    profiles = _profiles()
    if not profile_name or profile_name == "default":
        raise ValueError("拒绝删除 default profile")
    if not profiles.profile_exists(profile_name):
        return
    profiles.delete_profile(profile_name, yes=True)


def profile_exists(profile_name: str) -> bool:
    return bool(_profiles().profile_exists(profile_name))


def get_profile_dir(profile_name: str) -> Path:
    return Path(_profiles().get_profile_dir(profile_name))
