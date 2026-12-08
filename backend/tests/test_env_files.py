"""環境変数のファイル（.env）の扱いのテスト。

なぜテストにする: 秘密情報の入る .env がGitに入ることと、見本の書き漏れを防ぐため。
"""

import re
import subprocess
from pathlib import Path

import pytest
from dotenv import dotenv_values

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPOSITORY_DIR = BACKEND_DIR.parent
ENV_EXAMPLE_PATH = BACKEND_DIR / ".env.example"
CONFIG_PATH = BACKEND_DIR / "app" / "config.py"


def is_git_ignored(relative_path: str) -> bool:
    """パスがGitの除外対象かを調べる関数。

    relative_path: str リポジトリの直下からのパス。ファイルは無くてもよい。
    戻り値: bool 除外対象ならTrue。
    """

    # ブロック: --no-index で、追跡中かに関係なく除外の指定だけを調べる（0は除外、1は対象外）
    result = subprocess.run(
        ["git", "check-ignore", "--quiet", "--no-index", relative_path], cwd=REPOSITORY_DIR, check=False
    )
    assert result.returncode in (0, 1)
    return result.returncode == 0


@pytest.mark.parametrize("relative_path", [".env", "backend/.env", "backend/.env.local", "frontend/.env.local"])
def test_secret_env_files_are_ignored(relative_path: str) -> None:
    """秘密情報を入れる .env が除外されることのテスト。

    relative_path: str 除外されるべきパス。
    """

    assert is_git_ignored(relative_path)


@pytest.mark.parametrize(
    "relative_path", ["backend/.env.example", "frontend/.env.example", "frontend/.env.development"]
)
def test_shared_env_files_are_not_ignored(relative_path: str) -> None:
    """共有する設定の見本は除外されないことのテスト。

    relative_path: str Gitに入れるパス。
    """

    assert not is_git_ignored(relative_path)


def test_env_example_sets_nothing_when_copied() -> None:
    """見本をそのままコピーしても、何も設定されないことのテスト。"""

    assert dotenv_values(ENV_EXAMPLE_PATH) == {}


def test_env_example_lists_every_setting() -> None:
    """config.py が読む環境変数が、すべて見本に書かれていることのテスト。"""

    # ブロック: 設定の読み取り側と見本の側から、変数名を集める
    read_names = set(re.findall(r'"(SHIFT_[A-Z_]+)"', CONFIG_PATH.read_text(encoding="utf-8")))
    example_text = ENV_EXAMPLE_PATH.read_text(encoding="utf-8")
    listed_names = set(re.findall(r"^# (SHIFT_[A-Z_]+)=", example_text, flags=re.MULTILINE))

    # ブロック: 過不足がないことを確認する
    assert listed_names == read_names
