package dev.ga16.litweb.client.mixin;

import dev.ga16.litweb.client.RenderTypeInfo;
import net.minecraft.resources.Identifier;
import org.jspecify.annotations.Nullable;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
//? if >=1.21.11 {
import net.minecraft.client.renderer.rendertype.RenderSetup;
import net.minecraft.client.renderer.rendertype.RenderType;

@Mixin(RenderType.class)
abstract class RenderTypeMixin implements RenderTypeInfo {
	@Shadow
	@Final
	private RenderSetup state;

	@Shadow
	@Final
	protected String name;

	@Override
	public String litweb$name() {
		return name;
	}

	@Override
	public @Nullable Identifier litweb$texture() {
		return ((RenderStateAccessor) (Object) state).litweb$textures().get("Sampler0") instanceof TextureAccessor t ? t.litweb$location() : null;
	}

	@Override
	public boolean litweb$cull() {
		return ((RenderType) (Object) this).pipeline().isCull();
	}

	@Override
	public boolean litweb$blend() {
		//? if >=26.1 {
		return ((RenderType) (Object) this).hasBlending();
		//?} else
		//return ((RenderType) (Object) this).pipeline().getBlendFunction().isPresent();
	}

	@Override
	public boolean litweb$lightmap() {
		return ((RenderStateAccessor) (Object) state).litweb$useLightmap();
	}
}
//?} else {
/*import java.util.List;
import net.minecraft.client.renderer.RenderStateShard;
import net.minecraft.client.renderer.RenderType;

@Mixin(targets = "net.minecraft.client.renderer.RenderType$CompositeRenderType")
abstract class RenderTypeMixin extends RenderType implements RenderTypeInfo {
	@Shadow
	@Final
	private RenderType.CompositeState state;

	//? if >=1.21.5 {
	@Shadow
	@Final
	private com.mojang.blaze3d.pipeline.RenderPipeline renderPipeline;

	private RenderTypeMixin() {
		super("", 0, false, false, () -> {}, () -> {});
	}
	//?} else {
	/^private RenderTypeMixin() {
		super("", com.mojang.blaze3d.vertex.DefaultVertexFormat.POSITION, com.mojang.blaze3d.vertex.VertexFormat.Mode.QUADS, 0, false, false, () -> {}, () -> {});
	}
	^///?}

	private List<RenderStateShard> shards() {
		return ((RenderStateAccessor) (Object) state).litweb$states();
	}

	@Override
	public String litweb$name() {
		return name;
	}

	@Override
	public @Nullable Identifier litweb$texture() {
		for (RenderStateShard s : shards()) if (s instanceof RenderStateShard.EmptyTextureStateShard t) return ((TextureAccessor) t).litweb$cutoutTexture().orElse(null);
		return null;
	}

	@Override
	public boolean litweb$cull() {
		//? if >=1.21.5 {
		return renderPipeline.isCull();
		//?} else
		//return !shards().contains(NO_CULL);
	}

	@Override
	public boolean litweb$blend() {
		//? if >=1.21.5 {
		return renderPipeline.getBlendFunction().isPresent();
		//?} else
		//return !shards().contains(NO_TRANSPARENCY);
	}

	@Override
	public boolean litweb$lightmap() {
		return shards().contains(LIGHTMAP);
	}
}
*///?}
