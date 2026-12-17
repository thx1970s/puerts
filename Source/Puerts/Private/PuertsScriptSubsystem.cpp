// Copyright (c) 2026 @ChangQing. Licensed under the MIT License.

#include "PuertsScriptSubsystem.h"

#include "JsEnv.h"
#include "Misc/Paths.h"
#include "PuertsSetting.h"

#if WITH_EDITOR
#include "Misc/FileHelper.h"
#include "SourceFileWatcher.h"
#endif

#include UE_INLINE_GENERATED_CPP_BY_NAME(PuertsScriptSubsystem)

DEFINE_LOG_CATEGORY_STATIC(LogPuertsScript, Log, All);

namespace
{
	FString GetScriptRoot()
	{
		FString ScriptRoot = GetDefault<UPuertsSetting>()->ProjectScriptRootPath;
		if (FPaths::IsRelative(ScriptRoot))
		{
			ScriptRoot = FPaths::ProjectDir() / ScriptRoot;
		}
		return FPaths::ConvertRelativePathToFull(ScriptRoot);
	}
}

void UPuertsScriptSubsystem::Initialize(FSubsystemCollectionBase& Collection)
{
	Super::Initialize(Collection);

	const FString ScriptRoot = GetScriptRoot();
	if (!FPaths::FileExists(ScriptRoot / TEXT("QuickStart.js")))
	{
		UE_LOG(LogPuertsScript, Error, TEXT("Missing %s/QuickStart.js. Build the TypeScript workspace configured by Puerts settings before starting play."), *ScriptRoot);
		return;
	}

	JsEnv = MakeShared<puerts::FJsEnv>(ScriptRoot);
#if WITH_EDITOR
	SourceFileWatcher = MakeShared<puerts::FSourceFileWatcher>([WeakEnv = JsEnv.ToWeakPtr()](const FString& Path)
	{
		if (const TSharedPtr<puerts::FJsEnv> Env = WeakEnv.Pin())
		{
			TArray<uint8> Source;
			if (FFileHelper::LoadFileToArray(Source, *Path))
			{
				Env->ReloadSource(Path, puerts::PString(reinterpret_cast<const char*>(Source.GetData()), Source.Num()));
			}
			else
			{
				UE_LOG(LogPuertsScript, Warning, TEXT("Cannot reload %s"), *Path);
			}
		}
	});
	JsEnv->OnSourceLoaded([WeakWatcher = SourceFileWatcher.ToWeakPtr()](const FString& Path)
	{
		if (const TSharedPtr<puerts::FSourceFileWatcher> Watcher = WeakWatcher.Pin())
		{
			Watcher->OnSourceLoaded(Path);
		}
	});
#endif

	JsEnv->Start(TEXT("QuickStart"), {{TEXT("ScriptHost"), this}});
}

void UPuertsScriptSubsystem::Deinitialize()
{
#if WITH_EDITOR
	SourceFileWatcher.Reset();
#endif
	Super::Deinitialize();
	if (JsEnv)
	{
		JsEnv->LowMemoryNotification();
		JsEnv.Reset();
	}
}
